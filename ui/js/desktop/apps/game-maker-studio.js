(function () {
    'use strict';

    const { showModal, closeModal, setModalBusy, modalError, confirmAction } = window.GameMakerStudioModals;
    const studio = window.GameMakerStudioParts ||= {};
    const instances = new Map();
    const activeStatuses = new Set(['queued', 'planning', 'building', 'validating', 'waiting_preview', 'polishing', 'cancelling']);
    const terminalStatuses = new Set(['ready', 'failed', 'cancelled']);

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
            api: window.GameMakerStudioAPI.create(context.api, context.t),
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
                const view = state.viewID;
                if(await window.GameMakerStudioPreview?.flush(state)===false || state.disposed || view !== state.viewID)return false;
                return window.AuraDesktopEmail.files([{url:state.api.exportURL(state.project.id),name:(state.project.name||'game')+'.zip'}],signal);
            }
        }));
        state.fail = error => fail(state, error);
        state.addDiagnostic = diagnostic => studio.addDiagnostic(state, diagnostic);
        state.reloadProjectRecord = () => studio.reloadProjectRecord(state);
        state.refreshPreview = options => studio.refreshPreview(state, options);
        state.preparePreviewReplacement = () => studio.preparePreviewReplacement(state);
        state.resolvePlayStateRevisionConflict = () => studio.refreshLatestPreview(state, { force: true });
        container.innerHTML = shell(state);
        state.previewEmpty = container.querySelector('.gm-preview-empty');
        state.activity = window.GameMakerStudioActivity?.create(state);
        bindShell(state);
        window.addEventListener('message', state.previewListener = event => studio.handlePreviewMessage(state, event));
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
                            <ol class="gm-phases" data-gm-phases hidden>${studio.phaseMarkup(state, '')}</ol>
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
            studio.renderProjects(state);
            syncBusyPoll(state);
            if (state.projects.length) studio.openProject(state, state.projects[0].id);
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
                studio.showRetryModelModal(state);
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
                new: () => studio.showCreateModal(state),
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
                stop: () => studio.stopJob(state),
                older: () => studio.loadOlderMessages(state),
                reload: async () => {
                    const current = studio.currentView(state), job = state.job;
                    try {
                        if (state.job && activeStatuses.has(state.job.status)) {
                            const result = await state.api.buildJob(state.job.id);
                            if (!current() || state.job !== job) return;
                            if (!result.ok) { (result.diagnostics || []).forEach(d => studio.addDiagnostic(state, d)); return; }
                        }
                        return await studio.refreshLatestPreview(state, { force: true });
                    } catch (error) { if (current()) fail(state, error); }
                },
                adopt: () => studio.adoptWorkspace(state),
                fix_diagnostics: () => studio.fixDiagnostics(state),
                scene_debug: () => preview && preview.setSceneDebug(state, !state.sceneDebug),
                fullscreen: () => preview && preview.toggleFullscreen(state),
                open_tab: () => preview && preview.openTab(state),
                rename: () => studio.renameProject(state),
                delete: () => studio.deleteProject(state),
                'delete-project': () => studio.deleteProject(state, button.dataset.gmProject)
            };
            const action = actions[button.dataset.gmAction];
            if (action) action();
        });
        root.querySelector('[data-gm-projects]').addEventListener('click', event => {
            const item = event.target.closest('[data-project-id]');
            if (item) studio.openProject(state, item.dataset.projectId);
        });
        root.querySelector('[data-gm-mobile-projects]').addEventListener('change', event => {
            studio.openProject(state, event.target.value);
        });
        studio.trackConversationScroll(state);
        const form = root.querySelector('[data-gm-change-form]');
        const textarea = form.querySelector('textarea');
        form.addEventListener('submit', event => {
            event.preventDefault();
            studio.submitChange(state);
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
        studio.syncDiagnosticsControls(state);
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
            requestAnimationFrame(() => studio.scrollConversation(state, true));
        }
        state.container.querySelectorAll('[data-gm-steps] [data-gm-step]').forEach(button => {
            button.setAttribute('aria-pressed', button.dataset.gmStep === step ? 'true' : 'false');
        });
        return true;
    }

    async function playNow(state) {
        const current = studio.currentView(state);
        await setStudioStep(state, 'preview');
        if (!current()) return;
        await studio.refreshPreview(state);
        if (!current()) return;
        const shellEl = state.container.querySelector('[data-gm-preview]');
        if (shellEl && shellEl.scrollIntoView) shellEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function retryLastPrompt(state) {
        return studio.submitChange(state, true);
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
            const request = state.pollRequest = {};
            const capabilities = await state.api.capabilities();
            if (state.disposed || state.pollRequest !== request) return;
            state.capabilities = capabilities;
            state.activeJob = capabilities.active_job || null;
            studio.renderProjects(state);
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
        const active = Boolean(state.pendingStart || state.job && activeStatuses.has(state.job.status));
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
        studio.syncDiagnosticsControls(state);
        renderProjectContext(state);
        if (window.GameMakerStudioPreview && window.GameMakerStudioPreview.updateStaleBadge) {
            window.GameMakerStudioPreview.updateStaleBadge(state);
        }
        studio.renderDrift(state);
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
        if (state.disposed || error?.name === 'AbortError') return;
        showNotice(state, message, 'error');
    }

    function dispose(windowId) {
        const state = instances.get(windowId);
        if (!state) return;
        state.disposed = true;
        state.previewAbort?.abort();
        if (state.knowledgeClose) state.knowledgeClose();
        state.sessionActionOff?.();
        state.context.setWindowBeforeClose?.(windowId, null);
        state.activity?.dispose();
        if (state.assetBrowserCleanup) state.assetBrowserCleanup();
        if (state.modalLifecycleCleanup) state.modalLifecycleCleanup();
        state.modalLifecycleCleanup = null;
        state.previewVisibility?.disconnect();
        state.conversationResize?.disconnect();
        studio.closeEvents(state);
        stopElapsed(state);
        if (window.GameMakerStudioPreview) {window.GameMakerStudioPreview.cancelVisual(state);window.GameMakerStudioPreview.clearLoading(state);}
        if (state.busyPoll) clearInterval(state.busyPoll);
        if (state.moreDocListener) document.removeEventListener('click', state.moreDocListener);
        if (state.moreEscListener) document.removeEventListener('keydown', state.moreEscListener);
        if (state.previewListener) window.removeEventListener('message', state.previewListener);
        instances.delete(windowId);
    }

    const modalHelpers = { showModal, closeModal, setModalBusy, modalError, confirmAction };

    Object.assign(studio, {
        activeStatuses, applyCapabilities, autoGrow, bindShell, capabilityState,
        editOutcomeKey, fail, jobStartMillis, otherProjectBusy, setButton, setStudioStep,
        shell, showNotice, startElapsed, stepBarShown, stopElapsed, syncJobControls,
        terminalStatuses, updateJobBanner, updateStatus,
    });
    window.GameMakerStudioApp = { render, dispose, instances };
})();
