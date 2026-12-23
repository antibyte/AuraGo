(function () {
    'use strict';

    const { showModal, closeModal, setModalBusy, modalError, confirmAction, mediaToggle } = window.GameMakerStudioModals;
    const instances = new Map();
    const eventTypes = [
        'project_created', 'project_updated', 'job_status', 'phase', 'text_delta',
        'skill_activation', 'file_changed', 'asset_changed', 'preview_reload', 'tool_call', 'model_progress',
        'diagnostic', 'revision', 'validation_reset', 'validation_result', 'visual_result', 'visual_observation', 'visual_progress',
        'plan_summary', 'stream_ready', 'build_started', 'agent_capture', 'preview_diagnostic'
    ];
    const activeStatuses = new Set(['queued', 'planning', 'building', 'validating', 'waiting_preview', 'polishing', 'cancelling']);
    const terminalStatuses = new Set(['ready', 'failed', 'cancelled']);
    const phases = ['building', 'ready'];

    function sessionRevision(state) {
        return JSON.stringify([
            state.project?.id || '',
            state.project?.current_revision ?? null,
            state.project?.variant === 'voxel' && !!state.frame && !!state.previewGrant?.play_token
        ]);
    }

    function sessionDirty(state) {
        // The voxel runtime owns an in-memory play-state draft. Its flush protocol is the only
        // reliable way for the host to learn whether that draft needs a write.
        return !!(state.project?.variant === 'voxel' && state.frame && state.previewGrant?.play_token);
    }

    function registerSessionAction(state) {
        const context = state.context;
        if (typeof context.registerSessionAction !== 'function') return;
        state.sessionActionOff = context.registerSessionAction(state.windowId, {
            inspect: () => ({
                dirty: sessionDirty(state),
                revision: sessionRevision(state),
                label: state.project?.name || context.t('game_maker.title')
            }),
            decide: snapshot => context.decideSessionAction?.({ title: snapshot.title, label: snapshot.label, dirty: snapshot.dirty }),
            save: async expectedRevision => {
                if (state.disposed || sessionRevision(state) !== expectedRevision) return false;
                if (!sessionDirty(state)) return { revision: expectedRevision };
                if (state.playStateBusy || await window.GameMakerStudioPreview?.flush(state) !== true) return false;
                return !state.disposed && !state.playStateBusy && sessionRevision(state) === expectedRevision
                    ? { revision: expectedRevision }
                    : false;
            }
        });
    }

    function render(container, windowId, context) {
        dispose(windowId);
        const state = {
            container,
            windowId,
            context,
            api: window.GameMakerStudioAPI.create(context.api),
            capabilities: null,
            projects: [],
            project: null,
            messages: [],
            job: null,
            eventSource: null,
            lastEventID: 0,
            eventCatchup: false,
            backlogControl: null,
            gameplayStatus: '',
            drift: null,
            planSummary: null,
            latestJob: null,
            frame: null,
            channelID: '',
            diagnostics: [],
            selectedAssetPackIDs: [],
            selectedModelAssetIDs: [],
            selectedAssetSelections: [],
            selectedAssetDimensions: {},
            selectedPresentation: null,
            activeJob: null,
            jobStartedAt: 0,
            elapsedTimer: null,

            lastPhase: '',

            busyPoll: null,
            previewLoadTimer: null,
            previewLoadClear: null,
            previewStale: false,
            reconnecting: false,
            disposed: false
        };
        instances.set(windowId, state);
        registerSessionAction(state);
        window.AuraDesktopEmail?.attach(windowId, () => container.querySelector('[data-gm-action="export"]')?.parentElement, () => ({
            key:state.project?.id,disabled:state.disposed||!state.project?.current_revision,subject:state.project?.name,formats:['zip'],
            createFiles:async(_format,signal)=>{
                if(await window.GameMakerStudioPreview?.flush(state)===false)return false;
                return window.AuraDesktopEmail.files([{url:state.api.exportURL(state.project.id),name:(state.project.name||'game')+'.zip'}],signal);
            }
        }));
        state.fail = error => fail(state, error);
        state.addDiagnostic = diagnostic => addDiagnostic(state, diagnostic);
        state.reloadProjectRecord = () => reloadProjectRecord(state);
        state.refreshPreview = options => refreshPreview(state, options);
        state.preparePreviewReplacement = () => preparePreviewReplacement(state);
        state.resolvePlayStateRevisionConflict = () => refreshLatestPreview(state, { force: true });
        container.innerHTML = shell(state);
        state.activity = window.GameMakerStudioActivity?.create(state);
        bindShell(state);
        window.addEventListener('message', state.previewListener = event => handlePreviewMessage(state, event));
        context.setWindowBeforeClose?.(windowId, async () => {
            return await window.GameMakerStudioPreview.flush(state)
                || await confirmAction(state, context.t('game_maker.save_failed_title'), context.t('game_maker.leave_unsaved'));
        });
        initialize(state);
    }

    function shell(state) {
        const { esc, t } = state.context;
        const menuItem = (action, key, extra) =>
            `<button type="button" role="menuitem" ${extra || ''} data-gm-action="${action}" disabled>${esc(t(key))}</button>`;
        return `
            <div class="gm-studio" data-gm-window="${esc(state.windowId)}" data-gm-step="agent">
                <header class="gm-topbar">
                    <div class="gm-brand">
                        <img src="/img/desktop-icons/game-maker-studio.svg" alt="">
                        <div><strong>${esc(t('game_maker.title'))}</strong><span>${esc(t('game_maker.subtitle'))}</span></div>
                    </div>
                    <div class="gm-project-meta">
                        <span class="gm-status" data-gm-status role="status">${esc(t('game_maker.loading'))}</span>
                        <span class="gm-engine" data-gm-engine></span>
                    </div>
                    <nav class="gm-actions" aria-label="${esc(t('game_maker.project_actions'))}">
                        <button type="button" data-gm-action="assets">${esc(t('game_maker.assets'))}</button>
                        <button type="button" data-gm-action="export" disabled>${esc(t('game_maker.export_zip'))}</button>
                        <div class="gm-more" data-gm-more>
                            <button type="button" data-gm-more-toggle aria-haspopup="menu" aria-expanded="false"
                                aria-label="${esc(t('game_maker.more_actions'))}" title="${esc(t('game_maker.more_actions'))}">⋯</button>
                            <div class="gm-more-menu" data-gm-more-menu role="menu" hidden>
                                <button type="button" role="menuitem" data-gm-action="skills">${esc(t('game_maker.sources'))}</button>
                                ${menuItem('knowledge', 'game_maker.knowledge')}
                                ${menuItem('revisions', 'game_maker.revisions')}
                                ${menuItem('code', 'game_maker.open_code_studio')}
                                ${menuItem('rename', 'game_maker.rename')}
                                ${menuItem('delete', 'game_maker.delete', 'class="gm-menu-danger"')}
                            </div>
                        </div>
                    </nav>
                </header>
                <div class="gm-layout">
                    <aside class="gm-library">
                        <div class="gm-library-head">
                            <div><span>${esc(t('game_maker.library'))}</span><small data-gm-count>0</small></div>
                            <button type="button" class="gm-primary gm-new" data-gm-action="new">+ ${esc(t('game_maker.new_game'))}</button>
                        </div>
                        <div class="gm-project-list" data-gm-projects></div>
                    </aside>
                    <main class="gm-workspace">
                        <div class="gm-steps" role="group" data-gm-steps aria-label="${esc(t('game_maker.steps'))}">
                            <button type="button" data-gm-step="agent" aria-pressed="true">${esc(t('game_maker.step_agent'))}</button>
                            <button type="button" data-gm-step="preview" aria-pressed="false">${esc(t('game_maker.step_preview'))}</button>
                        </div>
                        <div class="gm-job-feed" data-gm-job-feed hidden>
                            <div class="gm-job-feed-head">
                                <span class="gm-job-spinner" data-gm-job-feed-spinner aria-hidden="true"></span>
                                <strong data-gm-job-feed-title></strong>
                                <span class="gm-job-feed-elapsed" data-gm-job-feed-elapsed></span>
                                <button type="button" class="gm-danger" data-gm-action="stop">${esc(t('game_maker.stop'))}</button>
                                <button type="button" class="gm-job-feed-toggle" data-gm-job-feed-toggle aria-expanded="false" hidden>▾</button>
                                <button type="button" class="gm-job-feed-dismiss" data-gm-job-feed-dismiss hidden
                                    aria-label="${esc(t('game_maker.job_feed_dismiss'))}" title="${esc(t('game_maker.job_feed_dismiss'))}">×</button>
                            </div>
                            <ol data-gm-job-feed-lines></ol>
                        </div>
                        <section class="gm-agent-pane">
                            <div class="gm-pane-head">
                                <div><span class="gm-kicker">${esc(t('game_maker.agent'))}</span><h2 data-gm-title>${esc(t('game_maker.choose_project'))}</h2></div>
                                <select class="gm-mobile-projects" data-gm-mobile-projects
                                    aria-label="${esc(t('game_maker.choose_project'))}" hidden></select>
                                <button type="button" class="gm-primary gm-narrow-new" data-gm-action="new">+ ${esc(t('game_maker.new_game'))}</button>
                            </div>
                            <div class="gm-job-banner" data-gm-job-banner hidden>
                                <span class="gm-job-spinner" aria-hidden="true"></span>
                                <div class="gm-job-banner-text">
                                    <strong>${esc(t('game_maker.job_banner_title'))}</strong>
                                    <span data-gm-job-phase></span>
                                </div>
                                <span class="gm-job-elapsed" data-gm-job-elapsed></span>
                                <button type="button" class="gm-danger" data-gm-action="stop">${esc(t('game_maker.stop'))}</button>
                            </div>
                            <ol class="gm-phases" data-gm-phases hidden>${phaseMarkup(state, '')}</ol>
                            <div class="gm-capability-notice" data-gm-capability-notice role="status" hidden>
                                <strong data-gm-capability-title></strong>
                                <span data-gm-capability-message></span>
                            </div>
                            <div class="gm-conversation" data-gm-conversation role="log" aria-live="polite">
                                <div class="gm-empty"><strong>${esc(t('game_maker.empty_title'))}</strong><span>${esc(t('game_maker.empty_hint'))}</span>
                                    <button type="button" class="gm-primary gm-empty-new" data-gm-action="new">+ ${esc(t('game_maker.new_game'))}</button>
                                </div>
                            </div>
                            <form class="gm-change-form" data-gm-change-form>
                                <label for="gm-change-${esc(state.windowId)}">${esc(t('game_maker.change_request'))}</label>
                                <div>
                                    <textarea id="gm-change-${esc(state.windowId)}" rows="2" maxlength="12000" disabled
                                        aria-describedby="gm-change-hint-${esc(state.windowId)}"
                                        placeholder="${esc(t('game_maker.change_placeholder'))}"></textarea>
                                    ${window.AuraDictation ? window.AuraDictation.buttonMarkup({ target: 'textarea', scope: '[data-gm-change-form]', disabled: true }) : ''}
                                    <button type="submit" class="gm-primary" disabled>${esc(t('game_maker.apply_change'))}</button>
                                </div>
                                <p class="gm-busy-hint" id="gm-change-hint-${esc(state.windowId)}" data-gm-form-hint hidden></p>
                                <p class="gm-drift-hint" data-gm-drift-hint hidden></p>
                                ${window.GameMakerStudioAssets ? window.GameMakerStudioAssets.selectionMarkup(state) : ''}
                            </form>
                        </section>
                        <section class="gm-preview-pane">
                            <div class="gm-pane-head">
                                <div><span class="gm-kicker">${esc(t('game_maker.live_preview'))}</span><h2 data-gm-preview-title>${esc(t('game_maker.preview_no_version'))}</h2></div>
                                <div class="gm-preview-tools">
                                    <button type="button" data-gm-action="scene_debug" aria-pressed="false" aria-label="${esc(t('game_maker.scene_debug'))}" title="${esc(t('game_maker.scene_debug'))}"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18"/></svg></button>
                                    <button type="button" data-gm-action="reload" disabled>${esc(t('game_maker.reload'))}</button>
                                    <button type="button" data-gm-action="fullscreen" disabled
                                        aria-label="${esc(t('game_maker.fullscreen'))}" title="${esc(t('game_maker.fullscreen'))}">⛶</button>
                                    <button type="button" data-gm-action="open_tab" disabled
                                        aria-label="${esc(t('game_maker.open_tab'))}" title="${esc(t('game_maker.open_tab'))}">↗</button>
                                </div>
                            </div>
                            <div class="gm-preview-shell" data-gm-preview>
                                <div class="gm-drift" data-gm-drift hidden>
                                    <span data-gm-drift-text></span>
                                    <button type="button" data-gm-action="adopt" hidden>${esc(t('game_maker.adopt_changes'))}</button>
                                </div>
                                <div class="gm-preview-empty">
                                    <img src="/img/desktop-icons/game-maker-studio.svg" alt="">
                                    <strong>${esc(t('game_maker.preview_waiting'))}</strong>
                                    <span>${esc(t('game_maker.preview_waiting_hint'))}</span>
                                </div>
                            </div>
                            <div class="gm-visual-strip" data-gm-visual hidden aria-live="polite"><span data-gm-visual-status>${esc(t('game_maker.agent_view'))}</span></div>
                            <details class="gm-diagnostics" data-gm-diagnostics>
                                <summary>${esc(t('game_maker.diagnostics'))} <span data-gm-diagnostic-count>0</span> <button type="button" class="gm-diagnostics-fix" data-gm-action="fix_diagnostics" data-gm-fix-diagnostics hidden>${esc(t('game_maker.fix_diagnostics'))}</button></summary>
                                <ul data-gm-diagnostic-list></ul>
                            </details>
                        </section>
                    </main>
                </div>
                <div class="gm-modal-layer" data-gm-modal hidden></div>
            </div>`;
    }

    async function initialize(state) {
        try {
            const [capabilities, projects] = await Promise.all([
                state.api.capabilities(),
                state.api.listProjects()
            ]);
            if (state.disposed) return;
            state.capabilities = capabilities;
            state.activeJob = capabilities.active_job || null;
            state.projects = projects.projects || [];
            applyCapabilities(state);
            renderProjects(state);
            syncBusyPoll(state);
            if (state.projects.length) openProject(state, state.projects[0].id);
            else {
                updateStatus(state, capabilityState(capabilities).status);
                renderProjectContext(state);
            }
        } catch (error) {
            fail(state, error);
        }
    }

    function bindShell(state) {
        const root = state.container.querySelector('.gm-studio');
        root.addEventListener('click', state.clickListener = event => {
            if (event.target.closest('[data-gm-more-toggle]')) {
                toggleMoreMenu(state);
                return;
            }
            if (!event.target.closest('[data-gm-more]')) closeMoreMenu(state);
            const play = event.target.closest('[data-gm-play]');
            if (play) {
                playNow(state);
                return;
            }
            const retry = event.target.closest('[data-gm-retry]');
            if (retry) {
                retryLastPrompt(state);
                return;
            }
            const retryModel = event.target.closest('[data-gm-retry-model]');
            if (retryModel) {
                showRetryModelModal(state);
                return;
            }
            const stepButton = event.target.closest('[data-gm-steps] [data-gm-step]');
            if (stepButton) {
                setStudioStep(state, stepButton.dataset.gmStep);
                return;
            }
            const fixButton = event.target.closest('[data-gm-fix-diagnostics]');
            if (fixButton) event.preventDefault();
            const button = event.target.closest('[data-gm-action]');
            if (!button) return;
            closeMoreMenu(state, true);
            const modals = window.GameMakerStudioModals;
            const preview = window.GameMakerStudioPreview;
            const actions = {
                new: () => showCreateModal(state),
                knowledge: () => {
                    if (!state.project || !window.AuraGoLearnings) return;
                    if (state.knowledgeClose) state.knowledgeClose();
                    state.knowledgeClose = window.AuraGoLearnings.open({ project: 'game-maker:' + state.project.id, parent: state.container, title: state.context.t('game_maker.knowledge') });
                },
                assets: () => window.GameMakerStudioAssets.show(state, modalHelpers),
                skills: () => modals ? modals.showSkillsModal(state, modalHelpers) : fail(state, new Error(state.context.t('game_maker.modules_load_failed'))),
                revisions: () => modals ? modals.showRevisionsModal(state, modalHelpers) : fail(state, new Error(state.context.t('game_maker.modules_load_failed'))),
                code: () => openInCodeStudio(state),
                export: () => exportProject(state),
                stop: () => stopJob(state),
                reload: async () => {
                    try {
                        if (state.job && activeStatuses.has(state.job.status)) {
                            const result = await state.api.buildJob(state.job.id);
                            if (!result.ok) { (result.diagnostics || []).forEach(d => addDiagnostic(state, d)); return; }
                        }
                        return await refreshLatestPreview(state, { force: true });
                    } catch (error) { addDiagnostic(state, { level: 'error', message: error.message }); }
                },
                adopt: () => adoptWorkspace(state),
                fix_diagnostics: () => fixDiagnostics(state),
                scene_debug: () => preview && preview.setSceneDebug(state, !state.sceneDebug),
                fullscreen: () => preview && preview.toggleFullscreen(state),
                open_tab: () => preview && preview.openTab(state),
                rename: () => renameProject(state),
                delete: () => deleteProject(state),
                'delete-project': () => deleteProject(state, button.dataset.gmProject)
            };
            const action = actions[button.dataset.gmAction];
            if (action) action();
        });
        root.querySelector('[data-gm-projects]').addEventListener('click', event => {
            const item = event.target.closest('[data-project-id]');
            if (item) openProject(state, item.dataset.projectId);
        });
        root.querySelector('[data-gm-mobile-projects]').addEventListener('change', event => {
            openProject(state, event.target.value);
        });
        trackConversationScroll(state);
        const form = root.querySelector('[data-gm-change-form]');
        const textarea = form.querySelector('textarea');
        form.addEventListener('submit', event => {
            event.preventDefault();
            submitChange(state);
        });
        textarea.addEventListener('keydown', event => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                form.requestSubmit();
            }
        });
        textarea.addEventListener('input', () => autoGrow(textarea));
        if (state.moreDocListener) document.removeEventListener('click', state.moreDocListener);
        if (state.moreEscListener) document.removeEventListener('keydown', state.moreEscListener);
        document.addEventListener('click', state.moreDocListener = event => {
            if (!event.target.closest || !event.target.closest('[data-gm-more]')) closeMoreMenu(state);
        });
        document.addEventListener('keydown', state.moreEscListener = event => {
            const menu = state.container.querySelector('[data-gm-more-menu]');
            if (!menu || menu.hidden) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                closeMoreMenu(state, true);
                return;
            }
            // The menu behaves like a menu: the arrows walk it, Home and End
            // jump to its ends.
            if (event.key === 'ArrowDown') { event.preventDefault(); moveMoreMenuFocus(state, 1); }
            else if (event.key === 'ArrowUp') { event.preventDefault(); moveMoreMenuFocus(state, -1); }
            else if (event.key === 'Home') { event.preventDefault(); moreMenuItems(state)[0]?.focus(); }
            else if (event.key === 'End') { event.preventDefault(); moreMenuItems(state).at(-1)?.focus(); }
        });
    }

    function moreMenuItems(state) {
        const menu = state.container.querySelector('[data-gm-more-menu]');
        if (!menu) return [];
        return [...menu.querySelectorAll('[role="menuitem"]')].filter(item => !item.disabled && item.offsetParent !== null);
    }

    function toggleMoreMenu(state) {
        const menu = state.container.querySelector('[data-gm-more-menu]');
        const toggle = state.container.querySelector('[data-gm-more-toggle]');
        const open = menu.hidden;
        menu.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
        // The menu takes the focus when it opens, so the keyboard stays in it.
        if (open) {
            const items = moreMenuItems(state);
            (items[0] || toggle).focus();
        }
    }

    function closeMoreMenu(state, returnFocus) {
        const menu = state.container.querySelector('[data-gm-more-menu]');
        if (!menu || menu.hidden) return;
        menu.hidden = true;
        const toggle = state.container.querySelector('[data-gm-more-toggle]');
        toggle.setAttribute('aria-expanded', 'false');
        if (returnFocus) toggle.focus();
    }

    function moveMoreMenuFocus(state, step) {
        const items = moreMenuItems(state);
        if (!items.length) return;
        const current = items.indexOf(document.activeElement);
        let next = current + step;
        if (next < 0) next = items.length - 1;
        if (next >= items.length) next = 0;
        items[next].focus();
    }

    function applyCapabilities(state) {
        const cap = state.capabilities || {};
        const availability = capabilityState(cap);
        const newButtons = state.container.querySelectorAll('[data-gm-action="new"]');
        const notice = state.container.querySelector('[data-gm-capability-notice]');
        let message = availability.messageKey ? state.context.t(availability.messageKey) : '';
        if (availability.status === 'skills-blocked') {
            const blocking = (cap.skills || [])
                .filter(skill => !['ready', 'verified', 'installed', 'updated'].includes(skill.status))
                .map(skill => `${skill.name}: ${skill.status}`);
            if (blocking.length) {
                message += ' ' + state.context.t('game_maker.skills_blocked_details', { details: blocking.join(', ') });
            }
        }
        newButtons.forEach(button => {
            button.disabled = availability.status !== 'ready';
            button.title = message;
        });
        notice.hidden = availability.status === 'ready';
        notice.querySelector('[data-gm-capability-title]').textContent =
            availability.status === 'ready' ? '' : state.context.t('game_maker.creation_unavailable');
        notice.querySelector('[data-gm-capability-message]').textContent = message;
        if (message) showNotice(state, message, 'warning');
        syncDiagnosticsControls(state);
    }

    function capabilityState(capabilities) {
        const cap = capabilities || {};
        if (!cap.enabled) {
            return { status: 'disabled', messageKey: 'game_maker.disabled_notice' };
        }
        if (cap.readonly) {
            return { status: 'readonly', messageKey: 'game_maker.readonly_notice' };
        }
        if (!cap.allow_create) {
            return { status: 'create-disabled', messageKey: 'game_maker.create_disabled_notice' };
        }
        return { status: 'ready', messageKey: '' };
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
        const key = editOutcomeKey(raw, project) || 'game_maker.status_' + raw.replaceAll('-', '_');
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
        const switching = state.project?.id && state.project.id !== projectID;
        if (state.disposed || state.projectRequestID !== requestID) return;
        if (state.project?.id !== projectID && await window.GameMakerStudioPreview?.flush(state) === false) return;
        if (state.disposed || state.projectRequestID !== requestID) return;
        if (state.project?.id !== projectID) state.lastRevisionRefreshAttempt = null;
        closeEvents(state);
        stopElapsed(state);

        state.lastPhase = '';

        state.gameplayStatus = '';
        state.previewStale = false;
        if (switching) {
            state.planSummary = null;
            state.latestJob = null;
            state.drift = null;
        }
        try {
            const body = await state.api.getProject(projectID);
            if (state.disposed || state.projectRequestID !== requestID) return;
            if (state.project?.id !== projectID) {
                window.GameMakerStudioPreview?.clearLoading(state);
                window.GameMakerStudioPreview?.cancelVisual(state);
                state.previewVisibility?.disconnect();
                state.previewRequestID = (state.previewRequestID || 0) + 1;
                state.frame = null; state.previewGrant = null; state.channelID = '';
                state.activity?.reset();
            }
            if (state.knowledgeClose && state.project?.id !== body.project.id) state.knowledgeClose();
            if (state.project?.id !== body.project.id) {
                const images = state.container.querySelector('[data-gm-visual]');
                images?.querySelectorAll('img').forEach(image => image.remove());
                if (images) images.hidden = true;
            }
            state.project = body.project;
            state.messages = body.messages || [];
            if (body.plan_summary) state.planSummary = body.plan_summary;
            if (body.latest_job) state.latestJob = body.latest_job;
            // A new-game dialog owns the live selection until it closes.
            if (!state.selectionHold && window.GameMakerStudioAssets?.applyProjectSelection) {
                window.GameMakerStudioAssets.applyProjectSelection(state);
            }
            state.job = null;
            clearDiagnostics(state);
            state.container.querySelector('[data-gm-phases]').innerHTML = phaseMarkup(state, '');
            renderProjects(state);
            if (state.activeJob && state.activeJob.project_id === state.project.id) {
                state.job = {
                    id: state.activeJob.job_id,
                    status: state.activeJob.status,
                    phase: state.activeJob.phase,
                    started_at: state.activeJob.started_at
                };
                state.jobStartedAt = jobStartMillis(state.job) || Date.now();
                state.container.querySelector('[data-gm-phases]').innerHTML = phaseMarkup(state, state.activeJob.phase);

            } else if (state.latestJob && terminalStatuses.has(state.latestJob.status)) {
                state.job = state.latestJob;
            }
            renderProject(state, true);
            connectEvents(state);
            refreshWorkspaceDrift(state);
            if (state.project.current_revision) refreshPreview(state);
        } catch (error) {
            if (!state.disposed && state.projectRequestID === requestID) fail(state, error);
        }
    }

    function renderProject(state, forceScroll) {
        renderProjectMeta(state);
        renderConversation(state);
        scrollConversation(state, forceScroll);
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
        setButton(state, 'revisions', true);
        setButton(state, 'knowledge', Boolean(window.AuraGoLearnings));
        setButton(state, 'rename', Boolean(state.capabilities.allow_edit), 'game_maker.readonly_notice');
        setButton(state, 'export', revisionReady, 'game_maker.no_revision_yet');
        setButton(state, 'reload', revisionReady, 'game_maker.no_revision_yet');
        setButton(state, 'fullscreen', revisionReady, 'game_maker.no_revision_yet');
        setButton(state, 'open_tab', revisionReady, 'game_maker.no_revision_yet');
        setButton(state, 'code', Boolean(state.capabilities.code_studio && revisionReady),
            revisionReady ? '' : 'game_maker.no_revision_yet');
        syncJobControls(state);
        updateStatus(state, state.job?.status || project.status || 'draft');
    }

    function renderConversation(state) {
        const { esc, t } = state.context;
        state.container.querySelector('[data-gm-conversation]').innerHTML = state.messages.length
            ? state.messages.map(message => messageMarkup(state, message)).join('')
            : `<div class="gm-empty"><strong>${esc(t('game_maker.agent_ready'))}</strong><span>${esc(state.project.description)}</span></div>`;
        renderPlanCard(state);
        if (!state.jobActive) renderOutcomeCard(state);
    }

    function messageMarkup(state, message) {
        const { esc, t } = state.context;
        const role = message.role === 'assistant' ? 'assistant' : 'user';
        // The internal "continue" prompt is not something the user wrote.
        if (role === 'user' && message.continuation === true) {
            return `<div class="gm-activity gm-message-system">${esc(t('game_maker.continued_job'))}</div>`;
        }
        return `<article class="gm-message gm-message-${role}">
            <span>${esc(role === 'assistant' ? t('game_maker.agent') : t('game_maker.you'))}${esc(formatTime(message.created_at))}</span>
            <p>${esc(message.content)}</p>
        </article>`;
    }

    function formatTime(iso) {
        const stamp = Date.parse(iso || '');
        if (!stamp) return '';
        try {
            return ' · ' + new Date(stamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        } catch (_) {
            return '';
        }
    }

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
        state.eventCatchup = true;
        state.backlogControl = null;
        state.backlogPreviewReload = null;
        const source = new EventSource(state.api.eventURL(state.project.id, state.lastEventID));
        state.eventSource = source;
        source.onopen = () => {
            if (state.disposed || source !== state.eventSource) return;
            state.reconnecting = false;
            updateStatus(state, state.job?.status || state.project?.status || 'draft');
        };
        eventTypes.forEach(type => source.addEventListener(type, event => {
            if (state.disposed || source !== state.eventSource) return;
            const body = parseEvent(event) || {};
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
        source.onerror = () => {
            if (state.disposed || source !== state.eventSource) return;
            state.reconnecting = true;
            updateStatus(state, terminalStatuses.has(state.job?.status) ? state.job.status : 'reconnecting');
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
        renderPlanCard(state);
    }

    function parseEvent(event) {
        try { return JSON.parse(event.data); } catch (_) { return null; }
    }

    function handleEvent(state, event) {
        if (!eventMatchesJob(state, event)) return;
        if (state.reconnecting) {
            state.reconnecting = false;
            updateStatus(state, (state.job && state.job.status) || (state.project && state.project.status) || 'ready');
        }
        const payload = event.payload || {};
        switch (event.type) {
        case 'job_status':
            handleJobStatus(state, payload);
            break;
        case 'plan_summary':
            state.planSummary = payload;
            renderPlanCard(state);
            break;
        case 'phase': {
            const step = payload.phase;
            state.lastPhase = step;
            if (!state.job) state.job = { id: event.job_id };
            state.job.phase = step;
            state.job.status = step;
            updateStatus(state, step);
            if (!state.jobStartedAt) state.jobStartedAt = jobStartMillis(state.job) || Date.now();
            state.container.querySelector('[data-gm-phases]').innerHTML = phaseMarkup(state, step);
            syncJobControls(state);
            break;
        }
        case 'text_delta':
            appendAgentDelta(state, payload.content || '');
            break;
        case 'diagnostic':
            addDiagnostic(state, payload);
            break;
        case 'build_started':
            state.buildID = payload.build_id;
            clearDiagnostics(state);
            break;
        case 'agent_capture':
            window.GameMakerStudioPreview?.showAgentCapture(state, payload);
            break;
        case 'preview_diagnostic':
            if (payload.build_id === state.buildID) addDiagnostic(state, { ...payload.diagnostic, build_id: payload.build_id });
            break;
        case 'preview_reload':
            if (payload.build_id) state.buildID = payload.build_id;
            if (state.revisionMutationInProgress === state.project?.id) break;
            if (state.project?.variant === 'voxel' && payload.revision != null) {
                refreshLatestPreview(state, { revision: payload.revision });
            } else {
                refreshPreview(state);
            }
            break;
        case 'revision':
            appendActivity(state, state.context.t('game_maker.revision_published'));
            if (state.revisionMutationInProgress === state.project?.id) break;
            if (state.project?.variant === 'voxel') {
                refreshLatestPreview(state, { revision: payload.revision });
            } else {
                reloadProjectRecord(state).then(() => {
                    if (!state.disposed) refreshPreview(state);
                });
            }
            break;
        }
        state.activity?.event(event);
    }

    function handleJobStatus(state, payload) {
        if (payload.job) state.job = payload.job;
        if (state.job && payload.status) state.job.status = payload.status;
        rememberJobOutcome(state, payload);
        if (state.job && !terminalStatuses.has(payload.status)) {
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
        const started = jobStartMillis(state.job);
        if (started) state.jobStartedAt = started;
        else if (!state.jobStartedAt) state.jobStartedAt = Date.now();
        updateStatus(state, payload.status || 'working');
        syncJobControls(state);
        if (!terminalStatuses.has(payload.status)) return;
        finalizeStreaming(state);
        stopElapsed(state);
        const status = payload.status;
        const job = state.job;
        state.latestJob = Object.assign({}, job || {});

        state.lastPhase = '';

        state.container.querySelector('[data-gm-phases]').innerHTML = phaseMarkup(state, status);
        reloadProjectRecord(state).then(() => {
            if (state.disposed || state.job !== job) return;
            if (status === 'ready') {
                const gameplay = payload.gameplay_status || state.gameplayStatus || job?.gameplay_status;
                if (state.project?.dimension === '3d' && state.project?.variant !== 'voxel' && gameplay === 'unverified') {
                    appendActivity(state, state.context.t('game_maker.gameplay_unverified'));
                }
            }
            renderProjects(state);
            refreshWorkspaceDrift(state);
        });
    }

    function finalizeStreaming(state) {
        state.container.querySelectorAll('.gm-message-assistant[data-streaming="true"]').forEach(message => {
            message.dataset.streaming = 'false';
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
        if (terminalStatuses.has(payload.status || state.job.status)) {
            state.latestJob = Object.assign({}, state.job);
        }
    }

    function renderPlanCard(state) {
        const log = state.container.querySelector('[data-gm-conversation]');
        if (!log) return;
        const existing = log.querySelector('[data-gm-plan]');
        const html = planCardMarkup(state);
        if (!html) {
            existing?.remove();
            return;
        }
        if (existing) {
            existing.outerHTML = html;
            return;
        }
        const outcome = log.querySelector('[data-gm-outcome]');
        if (outcome) outcome.insertAdjacentHTML('beforebegin', html);
        else log.insertAdjacentHTML('beforeend', html);
    }

    function planCardMarkup(state) {
        const plan = state.planSummary;
        if (!plan || typeof plan !== 'object') return '';
        const { esc, t } = state.context;
        const controls = Array.isArray(plan.controls) ? plan.controls.filter(Boolean) : [];
        const assets = Array.isArray(plan.assets) ? plan.assets : [];
        const rows = [];
        const template = [plan.template, plan.perspective].filter(Boolean).join(' · ');
        if (template) rows.push(`<div><dt>${esc(t('game_maker.plan_template'))}</dt><dd>${esc(template)}</dd></div>`);
        if (plan.objective) rows.push(`<div><dt>${esc(t('game_maker.plan_objective'))}</dt><dd>${esc(plan.objective)}</dd></div>`);
        if (controls.length) rows.push(`<div><dt>${esc(t('game_maker.plan_controls'))}</dt><dd>${esc(controls.join(', '))}</dd></div>`);
        if (assets.length) {
            const listed = assets.map(asset => [asset.role, asset.id].filter(Boolean).join(' · ')).filter(Boolean);
            if (listed.length) rows.push(`<div><dt>${esc(t('game_maker.plan_assets'))}</dt><dd>${esc(listed.join(', '))}</dd></div>`);
        }
        return `<article class="gm-result-card is-plan" data-gm-plan><strong>${esc(t('game_maker.plan_summary_title'))}</strong><dl>${rows.join('')}</dl></article>`;
    }

    function renderOutcomeCard(state) {
        const log = state.container.querySelector('[data-gm-conversation]');
        if (!log) return;
        log.querySelector('[data-gm-outcome]')?.remove();
        if (state.jobActive) return;
        const job = state.latestJob;
        if (!job || !terminalStatuses.has(job.status)) return;
        const kind = job.status === 'ready' ? 'success' : (job.status === 'failed' ? 'error' : 'cancelled');
        const message = kind === 'success'
            ? state.context.t('game_maker.revision_ready', { n: job.result_revision || state.project?.current_revision || '' })
            : (job.error || state.context.t(kind === 'cancelled' ? 'game_maker.status_cancelled' : 'game_maker.job_failed_title'));
        log.appendChild(outcomeCardElement(state, kind, message, job));
        scrollConversation(state);
    }

    // Old jobs carry the code "internal" with the raw agent message, so the
    // message decides when the code does not.
    function failureCode(kind, job) {
        const code = String(job && job.error_code || '');
        if (code && code !== 'internal') return code;
        const text = String(job && job.error || '');
        if (text.includes('model stream stalled')) return 'stream_idle_timeout';
        if (text.includes('model response incomplete')) return 'model';
        if (text.includes('tool_limit_final_response_invalid')) return 'tool_limit';
        if (text.includes('agent stopped without finish')) return 'unfinished';
        if (text.includes('exceeded its time limit')) return 'timeout';
        return kind === 'cancelled' ? 'cancelled' : (code || 'generic');
    }

    function failureHint(state, kind, job) {
        const { t } = state.context;
        const key = 'game_maker.failure_hint_' + failureCode(kind, job);
        const hint = t(key);
        return hint && hint !== key ? hint : t('game_maker.failure_hint_generic');
    }

    function outcomeCardElement(state, kind, message, job) {
        const { esc, t } = state.context;
        const card = document.createElement('div');
        card.className = `gm-result-card is-${kind}`;
        card.setAttribute('data-gm-outcome', '');
        const usage = usageMarkup(state, job);
        if (kind === 'success') {
            card.innerHTML = `<strong>${esc(message)}</strong>${usage}<button type="button" class="gm-primary" data-gm-play>${esc(t('game_maker.play_now'))}</button>`;
        } else {
            card.setAttribute('role', 'alert');
            const live = Number(state.project && state.project.current_revision) || 0;
            const titleKey = kind === 'cancelled' ? 'game_maker.status_cancelled'
                : (live > 0 ? 'game_maker.job_failed_edit_title' : 'game_maker.job_failed_title');
            const raw = job && job.error ? String(job.error) : '';
            card.innerHTML = `<strong>${esc(t(titleKey))}</strong>${usage}
                <p class="gm-result-hint">${esc(failureHint(state, kind, job))}</p>
                ${raw ? `<details class="gm-result-details"><summary>${esc(t('game_maker.failure_details'))}</summary><p>${esc(raw)}</p></details>` : ''}
                ${live > 0 ? `<p class="gm-result-note">${esc(t('game_maker.failure_live_unchanged', { n: live }))}</p>` : ''}
                <p class="gm-result-note">${esc(t('game_maker.draft_retained'))}</p>
                <div class="gm-result-actions">
                    <button type="button" class="gm-primary" data-gm-retry>${esc(t('game_maker.retry'))}</button>
                    <button type="button" data-gm-retry-model>${esc(t('game_maker.retry_model'))}</button>
                </div>`;
        }
        return card;
    }

    function usageMarkup(state, job) {
        const usage = job && job.usage;
        if (!usage || !Number(usage.calls)) return '';
        const { esc, t } = state.context;
        const tokens = usage.tokens == null
            ? t('game_maker.usage_tokens_unknown')
            : t('game_maker.usage_tokens', { count: usage.tokens });
        const cost = usage.cost_usd == null || !Number.isFinite(Number(usage.cost_usd)) || Number(usage.cost_usd) < 0
            ? t('game_maker.usage_cost_unknown')
            : t('game_maker.usage_cost', { cost: formatUsageCost(usage.cost_usd) });
        return `<p class="gm-result-usage">${esc(t('game_maker.usage_line', { calls: usage.calls, tokens, cost }))}</p>`;
    }

    function formatUsageCost(value) {
        const n = Number(value);
        const digits = n === 0 || n >= 0.01 ? 4 : 6;
        return n.toFixed(digits).replace(/\.?0+$/, '');
    }


    function stepBarShown(state) {
        const bar = state.container.querySelector('[data-gm-steps]');
        return !!(bar && bar.offsetParent);
    }

    async function setStudioStep(state, step) {
        if (step !== 'agent' && step !== 'preview') return false;
        const root = state.container.querySelector('.gm-studio');
        if (!root) return false;
        root.setAttribute('data-gm-step', step);
        // The agent pane may be display:none while the preview shows; its scroll is reset on return.
        if (step === 'preview') state.stickBeforeHide = state.stickBottom !== false;
        else if (state.stickBeforeHide) {
            state.stickBeforeHide = false;
            requestAnimationFrame(() => scrollConversation(state, true));
        }
        state.container.querySelectorAll('[data-gm-steps] [data-gm-step]').forEach(button => {
            button.setAttribute('aria-pressed', button.dataset.gmStep === step ? 'true' : 'false');
        });
        return true;
    }

    async function playNow(state) {
        await setStudioStep(state, 'preview');
        await refreshPreview(state);
        const shellEl = state.container.querySelector('[data-gm-preview]');
        if (shellEl && shellEl.scrollIntoView) shellEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function retryLastPrompt(state) {
        return submitChange(state, true);
    }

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


    function applyStartedJob(state, job) {
        state.jobStartedAt = jobStartMillis(job) || Date.now();

        state.lastPhase = '';

        state.gameplayStatus = '';
        state.previewStale = true;
        state.activeJob = { job_id: job.id, project_id: state.project.id, status: job.status, phase: job.phase, started_at: job.started_at };
        syncJobControls(state);
    }

    // Continue the retained draft with an explicit route override. The server
    // stores the new provider/model on the project, so the note in the dialog
    // is part of the contract, not a guess.
    async function startResumedJob(state, route) {
        if (!state.project || state.jobActive) return false;
        state.jobActive = true;
        state.container.querySelector('[data-gm-outcome]')?.remove();
        try {
            finalizeStreaming(state);
            const selection = postedSelection(state, true);
            const job = await state.api.startJob(state.project.id, Object.assign({
                prompt: '',
                resume: true,
                preview_diagnostics: currentPreviewDiagnostics(state),
                asset_pack_ids: selection.asset_pack_ids,
                model_asset_ids: selection.model_asset_ids,
                asset_selections: selection.asset_selections,
                presentation: selection.presentation,
                provider_id: state.project.provider_id,
                model: state.project.model
            }, route || {}));
            state.job = job;
            if (job && job.prompt) {
                state.messages.push({ role: 'user', content: job.prompt, continuation: true });
                renderConversation(state);
                scrollConversation(state);
            }
            if (route && route.provider_id) state.project.provider_id = route.provider_id;
            if (route && route.model) state.project.model = route.model;
            const index = state.projects.findIndex(item => item.id === state.project.id);
            if (index >= 0) state.projects[index] = state.project;
            applyStartedJob(state, job);
            return true;
        } catch (error) {
            state.jobActive = false;
            fail(state, error);
            return false;
        }
    }


    function showRetryModelModal(state) {
        if (!state.project || state.jobActive) return;
        const cap = state.capabilities || {};
        const { esc, t } = state.context;
        const eligibleProviders = (cap.providers || []).filter(provider => provider && provider.id && provider.usage !== 'decisions');
        const currentProvider = String(state.project.provider_id || cap.default_provider_id || '');
        const currentModel = String(state.project.model || cap.default_model || '');
        const providers = eligibleProviders.map(provider =>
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
                    <label>${esc(t('game_maker.provider'))}<select name="provider_id">${providers}</select></label>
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
                if (state.disposed) {
                    submitting = false;
                    return;
                }
                closeModal(state);
                const started = await startResumedJob(state, {
                    provider_id: String(form.elements.provider_id.value || ''),
                    model: String(form.elements.model.value || '').trim(),


                });
                if (!started) submitting = false;
            });
            form.elements.model?.focus();
        });
    }

    async function reloadProjectRecord(state) {
        if (!state.project) return false;
        const projectID = state.project.id;
        try {
            const body = await state.api.getProject(projectID);
            if (state.disposed || state.project?.id !== projectID) return false;
            state.project = body.project;
            state.messages = body.messages || state.messages;
            if (body.latest_job) state.latestJob = body.latest_job;
            if (body.plan_summary) state.planSummary = body.plan_summary;
            const index = state.projects.findIndex(item => item.id === state.project.id);
            if (index >= 0) state.projects[index] = state.project;
            renderProjects(state);
            if (state.jobActive) renderProjectMeta(state);
            else renderProject(state);
            return true;
        } catch (error) {
            fail(state, error);
            return false;
        }
    }

    function appendAgentDelta(state, content) {
        if (!content) return;
        const log = state.container.querySelector('[data-gm-conversation]');
        log.querySelector('.gm-empty')?.remove();
        let message = log.querySelector('.gm-message-assistant[data-streaming="true"]');
        if (!message) {
            message = document.createElement('article');
            message.className = 'gm-message gm-message-assistant';
            message.dataset.streaming = 'true';
            message.innerHTML = `<span>${state.context.esc(state.context.t('game_maker.agent'))}</span><p></p>`;
            log.appendChild(message);
        }
        message.querySelector('p').textContent += content;
        scrollConversation(state);
    }

    function appendActivity(state, content) {
        const log = state.container.querySelector('[data-gm-conversation]');
        const item = document.createElement('div');
        item.className = 'gm-activity';
        item.textContent = content;
        log.appendChild(item);
        scrollConversation(state);
    }

    async function preparePreviewReplacement(state) {
        if (await window.GameMakerStudioPreview?.flush(state) !== false) return true;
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
        const stillCurrentFrame = () => !state.disposed && state.project?.id === projectID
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
            if (!await reloadProjectRecord(state) || !stillCurrentFrame()) return false;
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
        if (state.disposed || state.project.id !== projectID || state.previewRequestID !== requestID) return;
        if (window.GameMakerStudioPreview) {window.GameMakerStudioPreview.cancelVisual(state);window.GameMakerStudioPreview.clearLoading(state);}
        try {
            const grant = await state.api.previewGrant(projectID);
            if (state.disposed || state.project.id !== projectID || state.previewRequestID !== requestID) return;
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
            if (state.disposed || state.project.id !== projectID || state.previewRequestID !== requestID) return;
            addDiagnostic(state, { level: 'error', message: error.message || String(error) });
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

    function currentPreviewDiagnostics(state) {
        const items = [];
        const seen = new Set();
        const push = item => {
            if (!item || !String(item.message || '').trim()) return;
            const level = String(item.level || 'runtime');
            const message = String(item.message).trim();
            const file = String(item.file || '').trim();
            const key = `${level}\0${message}\0${file}`;
            if (seen.has(key)) return;
            seen.add(key);
            items.push(file ? { level, message, file } : { level, message });
        };
        if (state.previewProjectID === state.project?.id) {
            (state.previewDiagnostics || []).forEach(push);
        }
        errorDiagnostics(state).forEach(push);
        return items;
    }

    function syncDiagnosticsControls(state) {
        const button = state.container?.querySelector('[data-gm-fix-diagnostics]');
        if (!button) return;
        const hasErrors = errorDiagnostics(state).length > 0;
        button.hidden = !hasErrors;
        const otherBusy = typeof otherProjectBusy === 'function' ? otherProjectBusy(state) : false;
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

    function showCreateModal(state) {
        const cap = state.capabilities;
        if (capabilityState(cap).status !== 'ready') return;
        if (!state.selectionHold) window.GameMakerStudioAssets?.holdSelection(state);
        const { esc, t } = state.context;
        const prefer3D=state.selectedFormaModels?.length || state.selectedModelAssetIDs?.length || state.selectedAssetSelections?.some(a=>state.selectedAssetDimensions[a.pack_id]==='3d');
        const formaAvailable = cap.forma_models && window.GameMakerStudioForma;
        const eligibleProviders = (cap.providers || []).filter(provider => provider && provider.id && provider.usage !== 'decisions');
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
                    if (window.GameMakerStudioAssets?.rememberAssetSelection) {
                        state.selectionHold = false;
                        state.selectionStash = null;
                        state.selectionHoldProject = '';
                        window.GameMakerStudioAssets.rememberAssetSelection(state, createdProject.id);
                    }
                    const selection = postedSelection(state, false, request.dimension);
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
                        music_generation: request.use_music_generation,


                    });
                    state.selectedFormaModels = [];
                    state.formaSelectionStash = null;
                    closeModal(state);
                    state.projects.unshift(createdProject);
                    state.jobStartedAt = jobStartMillis(job) || Date.now();
                    state.activeJob = { job_id: job.id, project_id: createdProject.id, status: job.status, phase: job.phase, started_at: job.started_at };
                    await openProject(state, createdProject.id);
                    if (!state.job) state.job = job;
                    syncJobControls(state);
                } catch (error) {
                    creating = false;
                    if (createdProject) {
                        state.formaSelectionProject = createdProject.id;
                        state.formaSelectionStash = null;
                        closeModal(state);
                        state.projects.unshift(createdProject);
                        await openProject(state, createdProject.id);
                        fail(state, error);
                    } else {
                        setModalBusy(layer, false);
                        modalError(layer, error.message || String(error));
                    }
                }
            });
        });
    }

    async function submitChange(state, resume = false, customPrompt = '') {
        const form = state.container.querySelector('[data-gm-change-form]');
        const input = form.querySelector('textarea');
        const hasCustomPrompt = !resume && Boolean(String(customPrompt || '').trim());
        const prompt = resume ? '' : (hasCustomPrompt ? String(customPrompt).trim() : input.value.trim());
        const otherBusy = typeof otherProjectBusy === 'function' ? otherProjectBusy(state) : false;
        const editable = Boolean(state.project && !state.jobActive &&
            state.capabilities && state.capabilities.allow_edit && !otherBusy);
        if ((!resume && !prompt) || !state.project || state.jobActive || (!hasCustomPrompt && input.disabled) || (hasCustomPrompt && !editable)) return;
        const selectionError=window.GameMakerStudioAssets?.selectionError(state,state.project.dimension);
        if(selectionError){fail(state,new Error(selectionError));return;}
        if (state.project.dimension !== '3d' && state.selectedModelAssetIDs?.length) {
            fail(state, new Error(state.context.t('game_maker.model_requires_3d')));
            return;
        }
        // Lock the form immediately so a double click / double Enter cannot
        // fire a second request while startJob is still in flight.
        state.jobActive = true;
        state.container.querySelector('[data-gm-outcome]')?.remove();
        input.disabled = true;
        const dictateBtn = form.querySelector('button[data-vd-dictate]');
        if (dictateBtn) dictateBtn.disabled = true;
        form.querySelector('button[type="submit"]').disabled = true;
        if (typeof syncDiagnosticsControls === 'function') syncDiagnosticsControls(state);
        if (!resume) {
            if (!hasCustomPrompt) {
                input.value = '';
                autoGrow(input);
            }
            state.messages.push({ role: 'user', content: prompt });
            renderConversation(state);
            scrollConversation(state, true);
        }
        try {
            finalizeStreaming(state);
            const selection = postedSelection(state, resume);
            const projectID = state.project.id;
            state.job = await state.api.startJob(projectID, {
                prompt,
                resume,
                preview_diagnostics: typeof currentPreviewDiagnostics === 'function'
                    ? currentPreviewDiagnostics(state)
                    : (state.previewProjectID === state.project.id ? (state.previewDiagnostics || []) : []),
                asset_pack_ids: selection.asset_pack_ids,
                model_asset_ids: selection.model_asset_ids,
                asset_selections: selection.asset_selections,
                ...(selection.forma_models && { forma_models: selection.forma_models }),
                presentation: selection.presentation,
                provider_id: state.project.provider_id,
                model: state.project.model
            });
            if (selection.forma_models && state.project?.id === projectID) {
                state.selectedFormaModels = (state.selectedFormaModels || []).filter(item =>
                    !selection.forma_models.some(sent => sent.model_id === item.model_id && sent.version === item.version));
                window.GameMakerStudioAssets?.updateSelection(state);
            }
            if (resume && state.job.prompt) {
                state.messages.push({ role: 'user', content: state.job.prompt, continuation: true });
                renderConversation(state);
                scrollConversation(state);
            }
            applyStartedJob(state, state.job);
        } catch (error) {
            if (!resume) {
                if (!hasCustomPrompt) {
                    input.value = prompt;
                    autoGrow(input);
                }
                state.messages.pop();
                renderConversation(state);
            }
            state.jobActive = false;
            input.disabled = false;
            if (dictateBtn) dictateBtn.disabled = false;
            form.querySelector('button[type="submit"]').disabled = false;
            if (typeof syncDiagnosticsControls === 'function') syncDiagnosticsControls(state);
            fail(state, error);
        }
    }

    async function fixDiagnostics(state) {
        const otherBusy = typeof otherProjectBusy === 'function' ? otherProjectBusy(state) : false;
        if (!state.project || state.jobActive || !state.capabilities?.allow_edit || otherBusy) return;
        if (!errorDiagnostics(state).length) return;
        const prompt = state.context.t('game_maker.fix_diagnostics_prompt');
        if (stepBarShown(state)) await setStudioStep(state, 'agent');
        return submitChange(state, false, prompt);
    }

    async function stopJob(state) {
        if (!state.job || state.job.status === 'cancelling' || !activeStatuses.has(state.job.status)) return;
        try {
            await state.api.cancelJob(state.job.id);
            state.job.status = 'cancelling';
            syncJobControls(state);
        } catch (error) {
            fail(state, error);
        }
    }

    async function renameProject(state) {
        if (!state.project || !state.capabilities.allow_edit || typeof state.context.promptDialog !== 'function') return;
        const name = await state.context.promptDialog(state.context.t('game_maker.rename_title'), state.project.name);
        if (!name || !String(name).trim()) return;
        try {
            state.project = await state.api.renameProject(state.project.id, String(name).trim());
            await reloadProjectRecord(state);
        } catch (error) {
            fail(state, error);
        }
    }

    async function deleteProject(state, projectID) {
        // The library deletes a chosen game; the toolbar deletes the open one.
        const target = (projectID && state.projects.find(item => item.id === projectID)) || state.project;
        if (!target || !state.capabilities || !state.capabilities.allow_delete) return;
        const confirmed = await confirmAction(state, state.context.t('game_maker.delete_title'),
            state.context.t('game_maker.delete_confirm', { name: target.name }));
        if (!confirmed) return;
        try {
            const removedID = target.id;
            await state.api.deleteProject(removedID);
            if (window.GameMakerStudioAssets?.forgetAssetSelection) window.GameMakerStudioAssets.forgetAssetSelection(removedID);
            state.projects = state.projects.filter(item => item.id !== removedID);
            if (state.project && state.project.id === removedID) {
                if (state.knowledgeClose) state.knowledgeClose();
                setButton(state, 'knowledge', false);
                state.project = null;
                state.job = null;
                state.drift = null;
                state.planSummary = null;
                state.latestJob = null;
                stopElapsed(state);
                closeEvents(state);
                state.activity?.dispose();
                state.container.innerHTML = shell(state);
                state.activity = window.GameMakerStudioActivity?.create(state);
                bindShell(state);
                clearDiagnostics(state);
                applyCapabilities(state);
                renderProjects(state);
                syncJobControls(state);
                updateStatus(state, state.capabilities.enabled ? 'ready' : 'disabled');
            } else {
                renderProjects(state);
            }
            showNotice(state, state.context.t('game_maker.deleted_notice', { name: target.name }), 'success');
        } catch (error) {
            fail(state, error);
        }
    }

    function openInCodeStudio(state) {
        if (!state.project || !state.capabilities.code_studio || typeof state.context.openApp !== 'function') return;
        state.context.openApp('code-studio', { path: state.project.project_key, pathKind: 'directory' });
    }

    function exportProject(state) {
        if (!state.project || !state.project.current_revision) return;
        const link = document.createElement('a');
        link.href = state.api.exportURL(state.project.id);
        link.download = '';
        link.rel = 'noopener';
        link.click();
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
                const allowed = count > 0 && !state.jobActive && !otherProjectBusy(state) && Boolean(state.capabilities?.allow_edit);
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
        if (driftCount(state.drift) <= 0 || otherProjectBusy(state)) return;
        state.adoptPending = true;
        try {
            const confirmed = await confirmAction(state, state.context.t('game_maker.adopt_title'), state.context.t('game_maker.adopt_confirm'));
            if (!confirmed || state.disposed || state.jobActive || !state.capabilities?.allow_edit) return;
            if (state.project?.variant === 'voxel' && state.preparePreviewReplacement && !await state.preparePreviewReplacement()) return;
            if (state.disposed || state.jobActive || driftCount(state.drift) <= 0) return;
            state.jobActive = true;
            state.container.querySelector('[data-gm-outcome]')?.remove();
            syncJobControls(state);
            state.job = await state.api.startJob(state.project.id, { adopt_workspace: true });
            state.jobStartedAt = jobStartMillis(state.job) || Date.now();

            state.lastPhase = '';

            state.gameplayStatus = '';
            state.previewStale = true;
            state.activeJob = { job_id: state.job.id, project_id: state.project.id, status: state.job.status, phase: state.job.phase, started_at: state.job.started_at };
            syncJobControls(state);
        } catch (error) {
            state.jobActive = false;
            syncJobControls(state);
            fail(state, error);
        } finally {
            state.adoptPending = false;
        }
    }

    function otherProjectBusy(state) {
        return Boolean(state.activeJob && state.project && state.activeJob.project_id !== state.project.id);
    }

    function busyProjectName(state) {
        const match = state.projects.find(item => state.activeJob && item.id === state.activeJob.project_id);
        return match ? match.name : '';
    }

    function syncBusyPoll(state) {
        const needsPoll = otherProjectBusy(state);
        if (needsPoll && !state.busyPoll) {
            state.busyPoll = setInterval(() => refreshActiveJob(state), 15000);
        } else if (!needsPoll && state.busyPoll) {
            clearInterval(state.busyPoll);
            state.busyPoll = null;
        }
    }

    async function refreshActiveJob(state) {
        if (state.disposed) return;
        try {
            const capabilities = await state.api.capabilities();
            if (state.disposed) return;
            state.capabilities = capabilities;
            state.activeJob = capabilities.active_job || null;
            renderProjects(state);
            syncJobControls(state);
        } catch (_) {
            // Keep the previous busy state when the poll fails.
        }
    }

    // The phase row and the composer hint describe the current project: with
    // no project they step aside instead of showing an empty pipeline.
    function renderProjectContext(state) {
        const phases = state.container.querySelector('[data-gm-phases]');
        // The two-step row carries no information; it stays in the DOM but never shows.
        if (phases) phases.hidden = true;
        // Without a project the stage has nothing to show, and it says so
        // instead of promising a game that does not exist.
        const previewEmpty = state.container.querySelector('.gm-preview-empty');
        if (previewEmpty) {
            previewEmpty.querySelector('strong').textContent = state.context.t(
                state.project ? 'game_maker.preview_waiting' : 'game_maker.choose_project');
            previewEmpty.querySelector('span').hidden = !state.project;
        }
        const hint = state.container.querySelector('[data-gm-form-hint]');
        if (!hint) return;
        if (!state.project) {
            // The composer stays disabled without a project, and it says why.
            hint.hidden = false;
            hint.textContent = state.context.t('game_maker.choose_project');
            return;
        }
        if (otherProjectBusy(state)) {
            hint.hidden = false;
            hint.textContent = state.context.t('game_maker.busy_other', { name: busyProjectName(state) });
            return;
        }
        hint.hidden = true;
    }

    function syncJobControls(state) {
        const active = Boolean(state.job && activeStatuses.has(state.job.status));
        state.jobActive = active;
        state.activity?.sync();
        updateJobBanner(state);
        const otherBusy = otherProjectBusy(state);
        const form = state.container.querySelector('[data-gm-change-form]');
        const editable = Boolean(state.project && !active &&
            state.capabilities && state.capabilities.allow_edit && !otherBusy);
        const textarea = form.querySelector('textarea');
        textarea.disabled = !editable;
        const dictate = form.querySelector('button[data-vd-dictate]');
        if (dictate) dictate.disabled = !editable;
        form.querySelector('button[type="submit"]').disabled = !editable;
        if (typeof syncDiagnosticsControls === 'function') syncDiagnosticsControls(state);
        renderProjectContext(state);
        if (window.GameMakerStudioPreview && window.GameMakerStudioPreview.updateStaleBadge) {
            window.GameMakerStudioPreview.updateStaleBadge(state);
        }
        renderDrift(state);
        syncBusyPoll(state);
    }

    function updateJobBanner(state) {
        const banner = state.container.querySelector('[data-gm-job-banner]');
        if (!banner) return;
        // The job feed already carries Stop and the timer while it is visible.
        const feed = state.container.querySelector('[data-gm-job-feed]');
        banner.hidden = !state.jobActive || Boolean(feed && !feed.hidden);
        if (!state.jobActive) {
            stopElapsed(state);
            return;
        }
        startElapsed(state);
        const phase = (state.job && (state.job.phase || state.job.status)) || '';
        const labelPhase = phase === 'waiting_preview' ? 'validating' : phase;
        let label = state.context.t('game_maker.phase_' + labelPhase);
        banner.querySelector('[data-gm-job-phase]').textContent = label;
        const cancelling = Boolean(state.job && state.job.status === 'cancelling');
        state.container.querySelectorAll('[data-gm-action="stop"]').forEach(stop => {
            stop.disabled = cancelling;
        });
    }

    function startElapsed(state) {
        if (state.elapsedTimer) return;
        if (!state.jobStartedAt) state.jobStartedAt = Date.now();
        const tick = () => {
            const text = formatElapsed(Date.now() - state.jobStartedAt);
            state.container.querySelectorAll('[data-gm-job-elapsed], [data-gm-job-feed-elapsed]').forEach(node => {
                node.textContent = text;
            });
        };
        tick();
        state.elapsedTimer = setInterval(tick, 1000);
    }

    function stopElapsed(state) {
        if (state.elapsedTimer) clearInterval(state.elapsedTimer);
        state.elapsedTimer = null;
    }

    function jobStartMillis(job) {
        const parsed = Date.parse(job && job.started_at || '');
        return Number.isFinite(parsed) ? parsed : 0;
    }

    function formatElapsed(ms) {
        const total = Math.max(0, Math.floor(ms / 1000));
        const minutes = Math.floor(total / 60);
        const seconds = total % 60;
        return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
    }

    function autoGrow(textarea) {
        textarea.style.height = 'auto';
        textarea.style.height = Math.min(textarea.scrollHeight, 180) + 'px';
    }

    function updateStatus(state, status) {
        const node = state.container.querySelector('[data-gm-status]');
        if (!node) return;
        const shown = status === 'waiting_preview' ? 'validating' : status;
        const editKey = editOutcomeKey(String(shown), state.project);
        const key = editKey || 'game_maker.status_' + String(shown || 'ready').replaceAll('-', '_');
        node.className = 'gm-status is-' + String(shown || 'ready') + (editKey ? ' is-edit-' + shown : '');
        node.textContent = state.context.t(key);
    }

    // A failed or cancelled edit of a playable game leaves its live version untouched.
    function editOutcomeKey(raw, project) {
        return Number(project && project.current_revision) > 0 && (raw === 'failed' || raw === 'cancelled')
            ? 'game_maker.status_edit_' + raw : '';
    }

    function setButton(state, action, enabled, reasonKey) {
        // A disabled control without a reason leaves the user guessing, so the
        // reason travels with it.
        const reason = enabled || !reasonKey ? '' : state.context.t(reasonKey);
        state.container.querySelectorAll(`[data-gm-action="${action}"]`).forEach(button => {
            button.disabled = !enabled;
            if (reason) button.title = reason;
            else button.removeAttribute('title');
        });
    }

    function showNotice(state, message, level) {
        if (typeof state.context.notify === 'function') {
            state.context.notify({ title: state.context.t('game_maker.title'), message, level });
        }
    }

    function fail(state, error) {
        const message = error && error.message ? error.message : String(error);
        addDiagnostic(state, { level: 'error', message });
        showNotice(state, message, 'error');
    }

    // The conversation follows new content only while the reader is at the
    // bottom; scrolling up pauses it until they come back.
    function scrollConversation(state, force) {
        const log = state.container.querySelector('[data-gm-conversation]');
        if (!log) return;
        if (force) state.stickBottom = true;
        if (state.stickBottom === false) return;
        log.scrollTop = log.scrollHeight;
    }

    function trackConversationScroll(state) {
        const log = state.container.querySelector('[data-gm-conversation]');
        state.conversationResize?.disconnect();
        state.conversationResize = null;
        if (!log) return;
        state.stickBottom = true;
        // Only real input pauses following; layout resets and clamping also fire
        // scroll events and must not.
        let userScrollAt = -Infinity;
        const noteUser = () => { userScrollAt = performance.now(); };
        ['wheel', 'touchmove', 'pointerdown', 'keydown'].forEach(type =>
            log.addEventListener(type, noteUser, { passive: true }));
        log.addEventListener('scroll', () => {
            // A hidden pane (display:none) resets its scroll position; that is not the reader.
            if (log.clientHeight === 0) return;
            const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight <= 32;
            if (nearBottom) state.stickBottom = true;
            else if (performance.now() - userScrollAt < 1000) state.stickBottom = false;
            else if (state.stickBottom !== false) log.scrollTop = log.scrollHeight;
        });
        if (typeof ResizeObserver === 'function') {
            state.conversationResize = new ResizeObserver(() => {
                if (state.stickBottom !== false) log.scrollTop = log.scrollHeight;
            });
            state.conversationResize.observe(log);
        }
    }

    function closeEvents(state) {
        if (state.eventSource) state.eventSource.close();
        state.eventSource = null;
        state.reconnecting = false;
        state.lastEventID = 0;
    }

    function dispose(windowId) {
        const state = instances.get(windowId);
        if (!state) return;
        state.disposed = true;
        if (state.knowledgeClose) state.knowledgeClose();
        state.sessionActionOff?.();
        state.context.setWindowBeforeClose?.(windowId, null);
        state.activity?.dispose();
        if (state.assetBrowserCleanup) state.assetBrowserCleanup();
        if (state.modalLifecycleCleanup) state.modalLifecycleCleanup();
        state.modalLifecycleCleanup = null;
        state.previewVisibility?.disconnect();
        state.conversationResize?.disconnect();
        closeEvents(state);
        stopElapsed(state);
        if (window.GameMakerStudioPreview) {window.GameMakerStudioPreview.cancelVisual(state);window.GameMakerStudioPreview.clearLoading(state);}
        if (state.busyPoll) clearInterval(state.busyPoll);
        if (state.moreDocListener) document.removeEventListener('click', state.moreDocListener);
        if (state.moreEscListener) document.removeEventListener('keydown', state.moreEscListener);
        if (state.previewListener) window.removeEventListener('message', state.previewListener);
        instances.delete(windowId);
    }

    const modalHelpers = { showModal, closeModal, setModalBusy, modalError, confirmAction };

    window.GameMakerStudioApp = { render, dispose, instances };
})();
