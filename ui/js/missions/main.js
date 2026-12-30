// AuraGo – missions_v2 page logic
// Extracted from missions_v2.html

/* ── i18n now in <head> ── */

// State
let missions = [];
let queue = { items: [], running: '' };
let webhooks = [];
let currentFilter = 'all';
let editingId = null;
let initialLoad = false; // Track if first load completed
let gridRendered = false; // Track if grid has been rendered at least once (for enter animation)
let viewMode = localStorage.getItem('missions-view-mode') || 'auto'; // 'grid' | 'list' | 'auto'
let expandedCards = new Set(); // Track expanded card IDs in grid view
let lastRenderedDataHash = ''; // Used to skip re-renders when nothing changed
let missionSearchQuery = '';
let invasionRevision = 0;
let invasionIssue = '';
let missionSaving = false;

const remoteAllowedTriggers = new Set(['system_startup', 'mqtt_message', 'home_assistant_state']);

function missionIsRunning(mission, queueState = queue) {
    if (!mission) return false;
    return mission.id === queueState.running || mission.status === 'running';
}

// Flow missions (execution_type "flow") are EasyDrag flows: read-only here. The server refuses to run a flow that
// is switched off (enabled false); a flow that was never published is always off.
function missionIsFlow(mission) {
    return !!mission && mission.execution_type === 'flow';
}

// flowRunBlock returns why a flow mission cannot run now, or '' when it can (and for every other mission).
function flowRunBlock(mission) {
    if (!missionIsFlow(mission)) return '';
    if (!mission.flow_published) return t('missions.flow_publish_first');
    if (mission.enabled === false) return t('missions.flow_switch_on_first');
    return '';
}

// flowStateLabel returns the visible state of a flow mission that cannot run, or ''.
function flowStateLabel(mission) {
    if (!missionIsFlow(mission)) return '';
    if (!mission.flow_published) return t('missions.flow_unpublished');
    if (mission.enabled === false) return t('missions.flow_paused');
    return '';
}

// requestError turns a failed response into an Error carrying the server's message (the `error` field of a JSON
// answer, else the raw text) and the HTTP status.
async function requestError(response) {
    const text = await response.text().catch(() => '');
    let message = text;
    try {
        const body = JSON.parse(text);
        if (body && typeof body.error === 'string' && body.error) message = body.error;
    } catch (_) { /* not JSON */ }
    const err = new Error(message || String(response.status));
    err.status = response.status;
    return err;
}

// flowRunErrorText returns the page's own text for a refused flow run, or '' to show the server's message. The
// answers carry no code, so it matches the server's English texts: "mission is disabled"
// (internal/tools/missions_v2_flow_runs.go:296) and "the flow has not been published yet" (internal/flows/service.go:111).
// Any other or reworded answer falls back to the server's text.
function flowRunErrorText(err) {
    const status = err && err.status;
    const message = (err && err.message) || '';
    if (status === 503) return t('missions.flows_unavailable');
    if (status === 400 && /disabled/i.test(message)) return t('missions.flow_switch_on_first');
    if (status === 409 && /not been published/i.test(message)) return t('missions.flow_publish_first');
    return '';
}

// decodeEntities undoes escapeHtml for plain-text uses such as a title attribute (escaped again there).
function decodeEntities(text) {
    return String(text)
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&');
}

function getRunningMissions(missionsList = missions, queueState = queue) {
    const seen = new Set();
    const running = [];
    const add = (mission) => {
        if (!mission || seen.has(mission.id)) return;
        seen.add(mission.id);
        running.push(mission);
    };
    if (queueState.running) {
        add(missionsList.find((m) => m.id === queueState.running));
    }
    missionsList.forEach((m) => {
        if (m.status === 'running') add(m);
    });
    return running;
}

function toastForMissionDispatch(data) {
    const status = data && data.status ? data.status : 'queued';
    if (status === 'running') return t('missions.toast_running');
    if (status === 'skipped') return t('missions.toast_trigger_skipped');
    return t('missions.toast_queued');
}

// Extract displayable text from mission last_output.
// Handles legacy entries where the raw OpenAI-format JSON was stored.
function extractLastOutput(raw) {
    if (!raw) return '';
    // Fast path: if it doesn't start with '{' it's already plain text
    if (!raw.trimStart().startsWith('{')) return raw;
    try {
        const obj = JSON.parse(raw);
        if (obj.choices && obj.choices.length > 0 && obj.choices[0].message) {
            return obj.choices[0].message.content || raw;
        }
    } catch (_) { /* not JSON */ }
    return raw;
}

/** Fills static [data-pw-icon] placeholders with the shared inline icons. */
function hydratePwIcons(root) {
    (root || document).querySelectorAll('[data-pw-icon]').forEach((el) => {
        el.innerHTML = pwIcon(el.getAttribute('data-pw-icon'));
    });
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    hydratePwIcons();
    bindMissionUI();
    updateViewToggle();
    loadData();
    // Live updates pushed via SSE — no more polling.
    window.AuraSSE.on('mission_update', function (payload) {
        if (!initialLoad) return; // wait for initial REST load
        missions = (payload && payload.missions) || [];
        queue = (payload && payload.queue) || { items: [], running: '' };
        render();
    });
});

function bindMissionUI() {
    if (typeof window._auragoApplySharedI18n === 'function') {
        window._auragoApplySharedI18n();
    }

    document.getElementById('open-mission-modal-btn')?.addEventListener('click', () => openMissionModal());
    document.getElementById('missions-search')?.addEventListener('input', (event) => {
        missionSearchQuery = (event.target.value || '').trim().toLowerCase();
        renderMissions();
    });
    document.getElementById('mission-form')?.addEventListener('submit', (event) => event.preventDefault());
    document.getElementById('cron-preset')?.addEventListener('change', (event) => applyCronPreset(event.target.value));
    document.getElementById('mission-modal-cancel-btn')?.addEventListener('click', () => closeModal('modal'));
    document.getElementById('mission-save-btn')?.addEventListener('click', saveMission);
    document.getElementById('remote-target-select')?.addEventListener('change', updateMissionAvailability);
    document.getElementById('prep-modal-cancel-btn')?.addEventListener('click', () => closeModal('prep-modal'));

    document.addEventListener('click', (event) => {
        const filterBtn = event.target.closest('.missions-filter-btn[data-filter]');
        if (filterBtn) {
            filterMissions(filterBtn.dataset.filter);
            return;
        }

        const viewBtn = event.target.closest('[data-view-mode]');
        if (viewBtn) {
            setViewMode(viewBtn.dataset.viewMode);
            return;
        }

        const closeBtn = event.target.closest('[data-modal-close]');
        if (closeBtn) {
            closeModal(closeBtn.dataset.modalClose);
            return;
        }

        const execType = event.target.closest('.exec-type-option[data-exec-type]');
        if (execType) {
            selectExecType(execType.dataset.execType);
            return;
        }

        const runnerType = event.target.closest('.mission-runner-option[data-runner-type]');
        if (runnerType) {
            selectRunnerType(runnerType.dataset.runnerType);
            return;
        }

        const triggerBtn = event.target.closest('.trigger-type-btn[data-trigger]');
        if (triggerBtn) {
            if (triggerBtn.disabled) return;
            selectTriggerType(triggerBtn.dataset.trigger);
            return;
        }

        const missionAction = event.target.closest('[data-mission-action]');
        if (!missionAction) return;

        if (missionAction.classList.contains('card-compact') && event.target.closest('.card-actions, a[href]')) {
            return;
        }

        const missionId = missionAction.dataset.missionId;
        switch (missionAction.dataset.missionAction) {
            case 'remove-from-queue':
                removeFromQueue(missionId);
                break;
            case 'open-edit':
                editMission(missionId);
                break;
            case 'run':
                runMission(missionId);
                break;
            case 'duplicate':
                duplicateMission(missionId);
                break;
            case 'delete':
                deleteMission(missionId);
                break;
            case 'toggle-expand':
                toggleCardExpand(missionId);
                break;
            case 'toggle-log':
                missionToggleLog(missionAction);
                break;
            case 'view-prepared':
                viewPreparedContext(missionId);
                break;
            case 'invalidate-prepared':
                invalidatePreparation(missionId);
                break;
            case 'prepare':
                prepareMission(missionId);
                break;
        }
    });
}

// Show loading skeleton
function showLoading() {
    const container = document.getElementById('missions-grid');
    container.innerHTML = `
                <div class="mission-card skeleton mission-card-skeleton"></div>
                <div class="mission-card skeleton mission-card-skeleton"></div>
                <div class="mission-card skeleton mission-card-skeleton"></div>
            `;
}

// Load data from API
async function loadData() {
    try {
        if (!initialLoad) {
            showLoading();
        }
        const response = await fetch('/api/missions/v2');
        const data = await response.json();
        missions = data.missions || [];
        queue = data.queue || { items: [], running: '' };
        initialLoad = true;
        try {
            render();
        } catch (renderErr) {
            console.error('Failed to render missions:', renderErr);
            document.getElementById('missions-grid').innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon">${pwIcon('alert')}</div>
                    <h3>${t('missions.empty_title')}</h3>
                    <p>${t('missions.empty_load_error')}</p>
                </div>`;
        }
    } catch (err) {
        console.error('Failed to load missions:', err);
        if (!initialLoad) {
            // Show error state on initial load failure
            document.getElementById('missions-grid').innerHTML = `
                        <div class="empty-state">
                            <div class="empty-icon">${pwIcon('alert')}</div>
                            <h3>${t('missions.empty_title')}</h3>
                            <p>${t('missions.empty_load_error')}</p>
                        </div>
                    `;
        }
    }
}

// Render everything
function render() {
    // Build a hash of the current data to avoid unnecessary DOM re-renders.
    // renderStatusBar() and updateViewToggle() only patch textContent/classes (no flicker).
    // renderMissions() and renderQueue() replace innerHTML — skip them when nothing changed.
    const dataHash = JSON.stringify(missions) + '||' + JSON.stringify(queue) + '||' + currentFilter + '||' + missionSearchQuery;
    const dataChanged = dataHash !== lastRenderedDataHash;
    lastRenderedDataHash = dataHash;

    renderStatusBar();
    if (dataChanged) {
        renderQueue();
        renderMissions();
    }
    updateViewToggle();
}

// ═══════════════════════════════════════════════════════════════
// VIEW MODE FUNCTIONS
// ═══════════════════════════════════════════════════════════════

function getEffectiveViewMode() {
    if (viewMode !== 'auto') return viewMode;
    // Auto: use list view when > 8 missions
    return missions.length > 8 ? 'list' : 'grid';
}

function setViewMode(mode) {
    viewMode = mode;
    localStorage.setItem('missions-view-mode', mode);
    renderMissions();
    updateViewToggle();
}

function updateViewToggle() {
    const effective = getEffectiveViewMode();
    document.querySelectorAll('#view-toggle button').forEach(btn => {
        const isActive = (viewMode === 'auto' && btn.dataset.mode === effective) ||
                        (viewMode !== 'auto' && btn.dataset.mode === viewMode);
        btn.classList.toggle('active', isActive);
    });
    // Update container class
    const container = document.getElementById('missions-grid');
    if (container) {
        container.classList.toggle('list-view', effective === 'list');
    }
}

function toggleCardExpand(id) {
    if (expandedCards.has(id)) {
        expandedCards.delete(id);
    } else {
        expandedCards.add(id);
    }
    renderMissions();
}

function missionToggleLog(toggleEl) {
    if (!toggleEl) return;
    toggleEl.classList.toggle('open');
    const log = toggleEl.nextElementSibling;
    if (log) log.classList.toggle('is-hidden');
}

// Status Bar
function renderStatusBar() {
    const total = missions.length;
    const running = missions.filter(m => m.status === 'running').length;
    const queued = queue.items.length;
    const triggered = missions.filter(m => m.execution_type === 'triggered').length;

    document.querySelector('#status-total .status-value').textContent = total;
    document.querySelector('#status-running .status-value').textContent = running;
    document.querySelector('#status-queued .status-value').textContent = queued;
    document.querySelector('#status-triggered .status-value').textContent = triggered;

    // Highlight running card
    const runningCard = document.getElementById('status-running');
    if (running > 0) {
        runningCard.classList.add('running');
    } else {
        runningCard.classList.remove('running');
    }
}

// Queue
function renderQueue() {
    const section = document.getElementById('queue-section');
    const container = document.getElementById('queue-items');

    const runningMissions = getRunningMissions();
    if (queue.items.length === 0 && runningMissions.length === 0) {
        section.classList.add('is-hidden');
        return;
    }

    section.classList.remove('is-hidden');
    let html = '';

    runningMissions.forEach((runningMission) => {
        html += `
                        <div class="queue-item queue-item-running priority-${escapeAttr(runningMission.priority)}">
                            <div class="queue-position">${pwIcon('refresh')}</div>
                            <div class="queue-info">
                                <div class="queue-name">${escapeHtml(runningMission.name)}</div>
                                <div class="queue-meta">${t('missions.queue_running_now')} | ${t('missions.queue_priority_prefix')} ${escapeHtml(runningMission.priority)}</div>
                            </div>
                            <span class="queue-trigger queue-trigger-active">${t('missions.queue_active_badge')}</span>
                        </div>
                    `;
    });

    // Show queued items
    queue.items.forEach((item, index) => {
        const mission = missions.find(m => m.id === item.mission_id);
        if (!mission) return;

        const priorityClass = item.priority === 3 ? 'high' : item.priority === 2 ? 'medium' : 'low';
        const triggerLabel = item.trigger_type ? `[${escapeHtml(item.trigger_type)}]` : '';

        html += `
                    <div class="queue-item priority-${priorityClass}">
                        <div class="queue-position">${index + 1}</div>
                        <div class="queue-info">
                            <div class="queue-name">${escapeHtml(mission.name)}</div>
                            <div class="queue-meta">${t('missions.queue_waiting_since')} ${formatTime(item.enqueued_at)} | ${t('missions.queue_priority_prefix')} ${escapeHtml(mission.priority)}</div>
                        </div>
                        ${triggerLabel ? `<span class="queue-trigger">${triggerLabel}</span>` : ''}
                        <button class="icon-btn" data-mission-action="remove-from-queue" data-mission-id="${escapeAttr(mission.id)}" title="${t('missions.queue_remove_title')}">
                            ${pwIcon('stop')}
                        </button>
                    </div>
                `;
    });

    container.innerHTML = html;
}

// Missions Grid
function renderMissions() {
    const container = document.getElementById('missions-grid');
    const mode = getEffectiveViewMode();

    let filtered = missions;
    if (currentFilter !== 'all') {
        filtered = filtered.filter(m => m.execution_type === currentFilter);
    }
    if (missionSearchQuery) {
        filtered = filtered.filter((m) => {
            const name = (m.name || '').toLowerCase();
            const prompt = (m.prompt || '').toLowerCase();
            return name.includes(missionSearchQuery) || prompt.includes(missionSearchQuery);
        });
    }

    if (filtered.length === 0) {
        const isSearchEmpty = missionSearchQuery.length > 0;
        const title = isSearchEmpty
            ? t('missions.empty_search_title')
            : (currentFilter === 'all' ? t('missions.empty_title') : t('missions.empty_no_missions_of_type'));
        const filteredEmpty = isSearchEmpty || currentFilter !== 'all';
        const desc = filteredEmpty ? t('missions.empty_search_desc') : t('missions.empty_desc');
        const cta = !filteredEmpty
            ? `<button class="btn btn-primary" type="button" id="missions-empty-create-btn">
                    <span>+</span> <span>${t('missions.btn_new_mission')}</span>
               </button>`
            : `<button class="btn btn-secondary" type="button" id="missions-clear-filter">${t('common.clear_filters')}</button>`;
        container.innerHTML = `
            <div class="empty-state">
                <div class="empty-icon">${pwIcon('bolt')}</div>
                <h3>${title}</h3>
                <p>${desc}</p>
                ${cta}
            </div>
        `;
        document.getElementById('missions-empty-create-btn')?.addEventListener('click', () => openMissionModal());
        document.getElementById('missions-clear-filter')?.addEventListener('click', () => {
            const search = document.getElementById('missions-search');
            search.value = '';
            missionSearchQuery = '';
            filterMissions('all');
            search.focus();
        });
        return;
    }

    const isFirstRender = !gridRendered;
    gridRendered = true;

    if (mode === 'list') {
        container.innerHTML = filtered.map(mission => renderMissionCompact(mission)).join('');
    } else {
        container.innerHTML = filtered.map(mission => renderMissionGrid(mission, isFirstRender)).join('');
    }
}

// missionCardActions returns the attributes of a card's Run, Duplicate and Edit buttons. Icon-only buttons keep
// their action as aria-label and carry the reason in title. Flow missions are edited in EasyDrag (Edit only
// explains that), cannot be duplicated here, and cannot run while they are unpublished or switched off.
function missionCardActions(mission, isRunning) {
    const flow = missionIsFlow(mission);
    const managed = t('missions.flow_managed');
    const runName = t('missions.card_btn_run_title');
    const runBlock = flowRunBlock(mission);
    const runOff = isRunning || !!runBlock;
    const iconButton = (name, reason, disabled) =>
        `aria-label="${escapeAttr(name)}" title="${escapeAttr(reason || name)}"${disabled ? ' disabled' : ''}`;
    return {
        run: iconButton(runName, runBlock, runOff),
        // The grid's Run button shows its label, which stays its accessible name.
        runLabelled: `title="${escapeAttr(runBlock || runName)}"${runOff ? ' disabled' : ''}`,
        duplicate: iconButton(t('missions.card_btn_duplicate_title'), flow ? managed : '', flow),
        edit: iconButton(t('missions.card_btn_edit_title'), flow ? managed : '', false)
    };
}

// Compact List View Card
function renderMissionCompact(mission) {
    const isRunning = missionIsRunning(mission);
    const isQueued = !isRunning && queue.items.some(i => i.mission_id === mission.id);
    const typeIcon = pwIcon({ scheduled: 'calendar', triggered: 'bolt', flow: 'puzzle' }[mission.execution_type] || 'pointer');
    const statusBadge = isRunning ? `<span class="badge badge-running">${t('missions.card_badge_running')}</span>` :
                       isQueued ? `<span class="badge badge-warning">${t('missions.card_badge_queued')}</span>` : mission.last_result === 'blocked' ? `<a class="badge badge-warning" href="/config#danger" target="_blank" rel="noopener" title="${escapeAttr(t('missions.action_rule_required'))}">${escapeHtml(t('missions.card_blocked'))}</a>` : '';
    const flowState = flowStateLabel(mission);
    const flowBadge = flowState ? `<span class="badge badge-idle">${escapeHtml(flowState)}</span>` : '';
    const prepBadge = renderPrepBadge(mission);
    const runnerBadge = mission.runner_type === 'remote'
        ? `<span class="badge badge-remote">${escapeHtml(mission.remote_egg_name || mission.remote_nest_name || t('missions.card_remote_badge'))}</span>`
        : '';

    const mid = escapeAttr(mission.id);
    const acts = missionCardActions(mission, isRunning);
    return `
        <div class="card-compact" data-mission-id="${mid}" data-mission-action="open-edit">
            <span class="card-icon" title="${escapeAttr(mission.execution_type)}">${typeIcon}</span>
            <span class="card-name">${escapeHtml(mission.name)}</span>
            ${mission.locked ? `<span class="card-icon" title="${t('missions.card_locked_title')}">${pwIcon('lock')}</span>` : ''}
            <div class="card-badges">${statusBadge}${flowBadge}${prepBadge}${runnerBadge}</div>
            <div class="card-actions">
                <button class="mc-btn mc-btn-run" data-mission-action="run" data-mission-id="${mid}" ${acts.run}>${pwIcon('play')}</button>
                ${renderPrepButton(mission, isRunning)}
                <button class="mc-btn" data-mission-action="duplicate" data-mission-id="${mid}" ${acts.duplicate}>${pwIcon('copy')}</button>
                <button class="mc-btn" data-mission-action="open-edit" data-mission-id="${mid}" ${acts.edit}>${pwIcon('edit')}</button>
                <button class="mc-btn mc-btn-danger" data-mission-action="delete" data-mission-id="${mid}" title="${t('missions.card_btn_delete_title')}" aria-label="${t('missions.card_btn_delete_title')}" ${mission.locked ? 'disabled' : ''}>${pwIcon('trash')}</button>
            </div>
        </div>
    `;
}

// Grid View Card (Expandable) — redesigned for clarity, hierarchy, touch-friendliness.
function renderMissionGrid(mission, isFirstRender) {
    const isRunning = missionIsRunning(mission);
    const isQueued = !isRunning && queue.items.some(i => i.mission_id === mission.id);
    const isWaiting = !isRunning && !isQueued && mission.status === 'waiting';
    const statusKind = isRunning ? 'running'
        : isQueued ? 'queued'
        : isWaiting ? 'waiting'
        : (mission.execution_type || 'manual');
    const statusClass = isRunning ? 'running' : isQueued ? 'queued' : isWaiting ? 'waiting' : '';
    const isBlocked = !isRunning && !isQueued && mission.last_result === 'blocked';
    const isExpanded = expandedCards.has(mission.id);
    const hasError = !isRunning && mission.last_result === 'error';

    const mid = escapeAttr(mission.id);
    const acts = missionCardActions(mission, isRunning);
    const statusChip = renderStatusChip(mission, isRunning, isQueued, isWaiting);
    const remoteBadge = mission.runner_type === 'remote'
        ? `<span class="badge badge-remote mc-remote-badge">${escapeHtml(mission.remote_egg_name || mission.remote_nest_name || t('missions.card_remote_badge'))}</span>`
        : '';
    const prepBadge = renderPrepBadge(mission);

    // One execution pill on every card so all tiles share the same anatomy.
    let execIcon = pwIcon('pointer');
    let execText = t('missions.filter_manual');
    if (mission.execution_type === 'scheduled') {
        execIcon = pwIcon('calendar');
        execText = mission.schedule ? escapeHtml(mission.schedule) : t('missions.filter_scheduled');
    } else if (mission.execution_type === 'triggered') {
        execIcon = pwIcon('bolt');
        execText = renderTriggerText(mission) || t('missions.filter_triggered');
    } else if (mission.execution_type === 'flow') {
        execIcon = pwIcon('puzzle');
        execText = t('missions.filter_flow');
    }
    // execText is HTML with escaped values; the title gets its plain text (escapeAttr escapes it again).
    const execPillTitle = decodeEntities(execText.replace(/<[^>]+>/g, ''));
    const triggerPill = `<div class="mc-trigger-pill" title="${escapeAttr(execPillTitle)}">${execIcon}<span>${execText}</span></div>`;
    const hasTriggerDetails = mission.execution_type === 'triggered' && !!renderTriggerText(mission);

    const lastRun = hasTime(mission.last_run) ? formatTime(mission.last_run) : t('missions.card_last_run_never');
    const resultIcon = hasError ? pwIcon('x-circle') : (mission.last_result === 'success' ? pwIcon('check-circle') : '');
    const resultClass = hasError ? 'mc-meta-item--error' : (mission.last_result === 'success' ? 'mc-meta-item--ok' : '');

    const lockedMark = mission.locked
        ? `<span class="mc-name-lock" title="${t('missions.card_locked_title')}">${pwIcon('lock')}</span>`
        : '';

    const fullPrompt = escapeHtml(mission.prompt || '');

    return `
        <article class="mission-card mc-card${statusClass ? ' ' + statusClass : ''}${isFirstRender ? ' entering' : ''}${isExpanded ? ' expanded' : ''}"
                 data-priority="${escapeAttr(mission.priority)}"
                 data-status="${escapeAttr(statusKind)}"
                 data-mission-id="${mid}">
            <header class="mc-header" data-mission-action="toggle-expand" data-mission-id="${mid}">
                <div class="mc-header-left">
                    ${statusChip}
                    ${remoteBadge}
                    ${prepBadge}
                </div>
                <button type="button"
                        class="mc-overflow-btn"
                        data-mission-action="toggle-expand"
                        data-mission-id="${mid}"
                        aria-label="${t('missions.card_more_actions')}"
                        title="${t('missions.card_more_actions')}"
                        aria-expanded="${isExpanded ? 'true' : 'false'}">
                    ${pwIcon('chevron-down')}
                </button>
            </header>
            <div class="mc-body">
                <h3 class="mc-name" title="${escapeAttr(mission.name)}">
                    <span class="mc-name-text">${escapeHtml(mission.name)}</span>
                    ${lockedMark}
                </h3>
                ${triggerPill}
                <p class="mc-prompt">${escapeHtml(mission.prompt)}</p>
                ${isBlocked ? `<p class="mc-rule-blocked">${escapeHtml(t('missions.action_rule_required'))} <a href="/config#danger" target="_blank" rel="noopener">${escapeHtml(t('missions.action_rules'))}</a></p>` : ''}
                <div class="mc-meta-row">
                    <div class="mc-meta">
                        <span class="mc-meta-item ${resultClass}">${resultIcon ? `<span class="mc-meta-icon">${resultIcon}</span>` : `<span class="mc-meta-icon">${pwIcon('clock')}</span>`}<span>${lastRun}</span></span>
                        <span class="mc-meta-item">${t('missions.meta_run_count', { count: mission.run_count })}</span>
                    </div>
                    <button type="button"
                            class="mc-cta-run"
                            data-mission-action="run"
                            data-mission-id="${mid}"
                            ${acts.runLabelled}>
                        ${pwIcon('play')}
                        <span class="mc-cta-label">${t('missions.card_run_label')}</span>
                    </button>
                </div>
            </div>
            <div class="mc-expand">
                <div class="mc-expand-inner">
                    ${mission.prompt ? `<div class="mc-prompt-full">${fullPrompt}</div>` : ''}
                    ${hasTriggerDetails ? `<div class="mc-trigger-full">
                        <div class="trigger-label">${t('missions.card_trigger_label')}</div>
                        <div class="trigger-value">${renderTriggerText(mission)}</div>
                    </div>` : ''}
                    ${mission.last_output ? `
                        <div class="mc-log-block">
                            <div class="mc-log-head">${pwIcon('doc')}<span>${t('missions.card_view_log')}</span></div>
                            <pre class="mc-log-body">${escapeHtml(extractLastOutput(mission.last_output))}</pre>
                        </div>` : ''}
                    <div class="mc-actions-secondary">
                        ${renderPrepButton(mission, isRunning)}
                        <button type="button" class="mc-btn" data-mission-action="duplicate" data-mission-id="${mid}" ${acts.duplicate}>${pwIcon('copy')}</button>
                        <button type="button" class="mc-btn" data-mission-action="open-edit" data-mission-id="${mid}" ${acts.edit}>${pwIcon('edit')}</button>
                        <button type="button" class="mc-btn mc-btn-danger" data-mission-action="delete" data-mission-id="${mid}" title="${t('missions.card_btn_delete_title')}" aria-label="${t('missions.card_btn_delete_title')}" ${mission.locked ? 'disabled' : ''}>${pwIcon('trash')}</button>
                    </div>
                </div>
            </div>
        </article>
    `;
}

// Status chip combines status (running/queued/waiting) and execution type into one element.
function renderStatusChip(mission, isRunning, isQueued, isWaiting) {
    let kind, label, icon;
    if (isRunning) {
        kind = 'running';
        label = t('missions.card_badge_running');
        icon = pwIcon('play');
    } else if (isQueued) {
        kind = 'queued';
        label = t('missions.card_badge_queued');
        icon = pwIcon('clock');
    } else if (isWaiting) {
        kind = 'waiting';
        label = t('missions.card_chip_waiting');
        icon = pwIcon('clock');
    } else if (mission.last_result === 'blocked') {
        kind = 'blocked';
        label = t('missions.card_blocked');
        icon = pwIcon('x-circle');
    } else {
        kind = mission.execution_type || 'manual';
        if (kind === 'scheduled') {
            label = t('missions.filter_scheduled');
            icon = pwIcon('calendar');
        } else if (kind === 'triggered') {
            label = t('missions.filter_triggered');
            icon = pwIcon('bolt');
        } else if (kind === 'flow') {
            // A flow that cannot run shows why (Not published yet / Paused) instead of its type.
            const state = flowStateLabel(mission);
            if (state) kind = 'flow-off';
            label = state || t('missions.filter_flow');
            icon = pwIcon('puzzle');
        } else {
            label = t('missions.filter_manual');
            icon = pwIcon('pointer');
        }
    }
    const priorityDot = `<span class="mc-status-chip__priority" data-priority="${escapeAttr(mission.priority)}" aria-hidden="true"></span>`;
    // A flow's state is a phrase that narrow cards cut off; its title keeps it readable.
    const title = kind === 'flow-off' ? ` title="${escapeAttr(label)}"` : '';
    return `<span class="mc-status-chip mc-status-chip--${escapeAttr(kind)}"${title}>${priorityDot}<span class="mc-status-chip__icon">${icon}</span><span class="mc-status-chip__label">${escapeHtml(label)}</span></span>`;
}

function renderTriggerText(mission) {
    const cfg = mission.trigger_config || {};
    let triggerText = '';

    switch (mission.trigger_type) {
        case 'mission_completed':
            const sourceName = cfg.source_mission_name || cfg.source_mission_id || t('missions.trigger_info_unknown_mission');
            const successText = cfg.require_success ? ' ' + t('missions.trigger_info_only_on_success') : '';
            triggerText = t('missions.trigger_info_when_completed', { name: escapeHtml(sourceName) }) + successText;
            break;
        case 'email_received':
            const filters = [];
            if (cfg.email_folder) filters.push(`${t('missions.trigger_info_folder_prefix')} ${escapeHtml(cfg.email_folder)}`);
            if (cfg.email_subject_contains) filters.push(`${t('missions.trigger_info_subject_prefix')} "${escapeHtml(cfg.email_subject_contains)}"`);
            if (cfg.email_from_contains) filters.push(`${t('missions.trigger_info_from_prefix')} "${escapeHtml(cfg.email_from_contains)}"`);
            triggerText = filters.length > 0 ? filters.join(' | ') : t('missions.trigger_info_any_email');
            break;
        case 'webhook':
            triggerText = `${t('missions.trigger_info_webhook_prefix')} ${escapeHtml(cfg.webhook_slug || cfg.webhook_id || t('missions.trigger_info_webhook_unknown'))}`;
            break;
        case 'egg_hatched':
            const eggLabel = cfg.egg_name || cfg.egg_id ? `${t('missions.trigger_info_egg_prefix')} ${escapeHtml(cfg.egg_name || cfg.egg_id)}` : t('missions.trigger_info_any_egg');
            const nestEggLabel = cfg.nest_name || cfg.nest_id ? `, ${t('missions.trigger_info_nest_prefix')} ${escapeHtml(cfg.nest_name || cfg.nest_id)}` : '';
            triggerText = `${pwIcon('egg')} ${eggLabel}${nestEggLabel}`;
            break;
        case 'nest_cleared':
            triggerText = `${pwIcon('nest')} ${cfg.nest_name || cfg.nest_id ? `${t('missions.trigger_info_nest_prefix')} ${escapeHtml(cfg.nest_name || cfg.nest_id)}` : t('missions.trigger_info_any_nest')}`;
            break;
        case 'mqtt_message':
            const mqttParts = [`${t('missions.trigger_info_mqtt_topic_prefix')} ${escapeHtml(cfg.mqtt_topic || '#')}`];
            if (cfg.mqtt_payload_contains) mqttParts.push(`${t('missions.trigger_info_mqtt_payload_prefix')} "${escapeHtml(cfg.mqtt_payload_contains)}"`);
            if (cfg.mqtt_min_interval_seconds) mqttParts.push(`${t('missions.trigger_info_mqtt_min_interval_prefix')} ${escapeHtml(String(cfg.mqtt_min_interval_seconds))}s`);
            triggerText = `${pwIcon('radio')} ${mqttParts.join(' | ')}`;
            break;
        case 'system_startup':
            triggerText = `${t('missions.trigger_system_startup_badge')}`;
            break;
        case 'home_assistant_state': {
            const parts = [`${t('missions.trigger_info_ha_entity_prefix')} ${escapeHtml(cfg.ha_entity_id || t('missions.trigger_info_ha_any_entity'))}`];
            if (cfg.ha_state_equals) parts.push(`${t('missions.trigger_info_ha_state_prefix')} "${escapeHtml(cfg.ha_state_equals)}"`);
            triggerText = `${pwIcon('home')} ${parts.join(' | ')}`;
            break;
        }
        case 'device_connected': {
            const devName = cfg.device_name || cfg.device_id || t('missions.trigger_info_any_device');
            triggerText = `${pwIcon('plug')} ${t('missions.trigger_info_device_connected_prefix')} ${escapeHtml(devName)}`;
            break;
        }
        case 'device_disconnected': {
            const devName2 = cfg.device_name || cfg.device_id || t('missions.trigger_info_any_device');
            triggerText = `${pwIcon('bolt')} ${t('missions.trigger_info_device_disconnected_prefix')} ${escapeHtml(devName2)}`;
            break;
        }
        case 'fritzbox_call': {
            const typeLabel = cfg.call_type ? escapeHtml(cfg.call_type) : t('missions.trigger_info_fritzbox_any');
            triggerText = `${pwIcon('phone')} ${t('missions.trigger_info_fritzbox_prefix')} ${typeLabel}`;
            break;
        }
        case 'budget_warning':
            triggerText = `${pwIcon('wallet')} ${t('missions.trigger_budget_warning_badge')}`;
            break;
        case 'budget_exceeded':
            triggerText = `${pwIcon('ban')} ${t('missions.trigger_budget_exceeded_badge')}`;
            break;
        case 'planner_appointment_due': {
            const parts = [];
            if (cfg.planner_appointment_id) parts.push(`${t('missions.trigger_info_planner_appointment_id_prefix')} ${escapeHtml(cfg.planner_appointment_id)}`);
            if (cfg.planner_title_contains) parts.push(`${t('missions.trigger_info_planner_title_prefix')} "${escapeHtml(cfg.planner_title_contains)}"`);
            triggerText = `${pwIcon('calendar')} ${parts.length > 0 ? parts.join(' | ') : t('missions.trigger_info_planner_any_appointment')}`;
            break;
        }
        case 'planner_todo_overdue': {
            const parts = [];
            if (cfg.planner_todo_id) parts.push(`${t('missions.trigger_info_planner_todo_id_prefix')} ${escapeHtml(cfg.planner_todo_id)}`);
            if (cfg.planner_title_contains) parts.push(`${t('missions.trigger_info_planner_title_prefix')} "${escapeHtml(cfg.planner_title_contains)}"`);
            triggerText = `${pwIcon('note')} ${parts.length > 0 ? parts.join(' | ') : t('missions.trigger_info_planner_any_todo')}`;
            break;
        }
        case 'planner_operational_issue': {
            const parts = [];
            if (cfg.planner_issue_source) parts.push(`${t('missions.trigger_info_planner_issue_source_prefix')} ${escapeHtml(cfg.planner_issue_source)}`);
            if (cfg.planner_issue_severity) parts.push(`${t('missions.trigger_info_planner_issue_severity_prefix')} ${escapeHtml(cfg.planner_issue_severity)}`);
            if (cfg.planner_title_contains) parts.push(`${t('missions.trigger_info_planner_title_prefix')} "${escapeHtml(cfg.planner_title_contains)}"`);
            triggerText = `${pwIcon('alert')} ${parts.length > 0 ? parts.join(' | ') : t('missions.trigger_info_planner_any_issue')}`;
            break;
        }
    }
    if (cfg.min_interval_seconds) {
        const intervalText = `${t('missions.trigger_info_min_interval_prefix')} ${escapeHtml(String(cfg.min_interval_seconds))}s`;
        triggerText = triggerText ? `${triggerText} | ${intervalText}` : intervalText;
    }
    return triggerText;
}

function renderTriggerInfo(mission) {
    const triggerText = renderTriggerText(mission);
    return `
                <div class="mission-trigger">
                    <div class="trigger-label">${t('missions.card_trigger_label')}</div>
                    <div class="trigger-value">${triggerText}</div>
                </div>
            `;
}

// Filter chips
function filterMissions(type) {
    currentFilter = type;
    document.querySelectorAll('.missions-filter-btn[data-filter]').forEach((btn) => {
        const active = btn.dataset.filter === type;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    renderMissions();
}

// Modal
function openMissionModal(missionId = null, copySource = null) {
    editingId = missionId;
    selectTriggerType('');
    document.getElementById('modal-title').textContent = missionId ? t('missions.modal_title_edit') : t('missions.modal_title_new');

    if (missionId) {
        const mission = missions.find(m => m.id === missionId);
        if (mission) {
            document.getElementById('mission-id').value = mission.id;
            document.getElementById('mission-name').value = mission.name;
            document.getElementById('mission-prompt').value = mission.prompt;
            document.getElementById('mission-priority').value = mission.priority;
            document.getElementById('mission-locked').checked = mission.locked;
            document.getElementById('mission-auto-prepare').checked = mission.auto_prepare || false;

            selectRunnerType(mission.runner_type || 'local');
            selectExecType(mission.execution_type);

            if (mission.execution_type === 'scheduled') {
                document.getElementById('cron-schedule').value = mission.schedule || '';
                syncCronPreset(mission.schedule || '');
            } else if (mission.execution_type === 'triggered') {
                selectTriggerType(mission.trigger_type);
                fillTriggerConfig(mission.trigger_config, mission.trigger_type);
            }
        }
    } else {
        document.getElementById('mission-form').reset();
        document.getElementById('mission-id').value = '';
        syncCronPreset('');
        selectRunnerType('local');
        selectExecType('manual');
    }

    // Load mission selector for triggers
    loadMissionSelector();
    // Load webhooks
    loadWebhooks();
    loadInvasionData(missionId ? missions.find(m => m.id === missionId) : copySource);
    // Load cheatsheet picker
    loadCheatsheetPicker(missionId ? (missions.find(m => m.id === missionId)?.cheatsheet_ids || []) : []);

    openModal('modal');
}

// Execution Type Selection
function selectExecType(type) {
    document.querySelectorAll('.exec-type-option').forEach(opt => {
        if (opt.querySelector('input').value === type) {
            opt.querySelector('input').checked = true;
        }
    });

    document.getElementById('config-scheduled').classList.toggle('is-hidden', type !== 'scheduled');
    document.getElementById('config-triggered').classList.toggle('is-hidden', type !== 'triggered');
    updateRemoteTriggerAvailability();
}

function selectRunnerType(type) {
    const normalized = type === 'remote' ? 'remote' : 'local';
    document.querySelectorAll('.mission-runner-option').forEach(opt => {
        const input = opt.querySelector('input');
        input.checked = input.value === normalized;
        opt.classList.toggle('active', input.checked);
    });
    document.getElementById('remote-target-group')?.classList.toggle('is-hidden', normalized !== 'remote');
    updateRemoteTriggerAvailability();
}

function currentRunnerType() {
    return document.querySelector('input[name="runner-type"]:checked')?.value || 'local';
}

function updateRemoteTriggerAvailability() {
    const isRemote = currentRunnerType() === 'remote';
    document.querySelectorAll('.trigger-type-btn').forEach(btn => {
        const disabled = isRemote && !remoteAllowedTriggers.has(btn.dataset.trigger);
        btn.disabled = disabled;
        btn.classList.toggle('is-disabled', disabled);
        btn.title = disabled ? t('missions.trigger_remote_disabled_title') : '';
    });

    if (document.querySelector('.trigger-type-btn.active:disabled')) selectTriggerType('');
    updateMissionAvailability();
}

// Cron Preset Selection
function applyCronPreset(value) {
    if (value) {
        document.getElementById('cron-schedule').value = value;
    }
}

function syncCronPreset(schedule) {
    const sel = document.getElementById('cron-preset');
    if (!sel) return;
    const match = Array.from(sel.options).find(o => o.value === schedule);
    sel.value = match ? schedule : '';
}

// Trigger Type Selection
function selectTriggerType(type) {
    let selected = '';
    document.querySelectorAll('.trigger-type-btn').forEach(btn => {
        const active = !btn.disabled && btn.dataset.trigger === type;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
        if (active) selected = type;
    });

    document.querySelectorAll('.trigger-fields').forEach(field => {
        field.classList.toggle('active', !!selected && field.id === 'trigger-' + selected);
    });
    updateMissionAvailability();
}

// Load mission selector
function loadMissionSelector() {
    const container = document.getElementById('mission-selector');
    const manualMissions = missions.filter(m => m.execution_type === 'manual' || m.execution_type === 'scheduled' || m.execution_type === 'flow');

    if (manualMissions.length === 0) {
        container.innerHTML = '<div class="mission-trigger-empty">' + t('missions.trigger_no_suitable_missions') + '</div>';
        return;
    }

    const typeLabels = { manual: t('missions.filter_manual'), scheduled: t('missions.filter_scheduled'), flow: t('missions.filter_flow') };
    container.innerHTML = manualMissions.map(m => `
                <label class="mission-option">
                    <input type="radio" name="source-mission" value="${escapeAttr(m.id)}" data-name="${escapeAttr(m.name)}">
                    <div class="mission-option-info">
                        <div class="mission-option-name">${escapeHtml(m.name)}</div>
                        <div class="mission-option-meta">${escapeHtml(typeLabels[m.execution_type] || m.execution_type)} • ${escapeHtml(m.priority)} • ${t('missions.meta_run_count', { count: m.run_count })}</div>
                    </div>
                </label>
            `).join('');
}

// Load webhooks
async function loadWebhooks() {
    try {
        const response = await fetch('/api/webhooks');
        webhooks = await response.json();

        const select = document.getElementById('webhook-select');
        select.innerHTML = webhooks.length === 0
            ? '<option value="">' + t('missions.trigger_webhook_none') + '</option>'
            : webhooks.map(w => `<option value="${escapeAttr(w.id)}" data-slug="${escapeAttr(w.slug)}">${escapeHtml(w.name)} (${escapeHtml(w.slug)})</option>`).join('');
    } catch (err) {
        console.error('Failed to load webhooks:', err);
    }
}

function updateMissionAvailability() {
    const remote = currentRunnerType() === 'remote';
    const trigger = document.querySelector('input[name="exec-type"]:checked')?.value === 'triggered'
        ? document.querySelector('.trigger-type-btn.active')?.dataset.trigger : '';
    const needsInvasion = trigger === 'egg_hatched' || trigger === 'nest_cleared';
    const target = document.getElementById('remote-target-select');
    const remoteIssue = ['invasion_disabled', 'form_remote_target_loading'].includes(invasionIssue) ? invasionIssue : target.dataset.issue;
    target.disabled = !!remoteIssue;
    for (const hint of document.querySelectorAll('[data-invasion-hint]')) {
        const issue = hint.dataset.invasionHint === 'remote' ? remoteIssue : invasionIssue;
        hint.textContent = issue ? t('missions.' + issue) : '';
        hint.hidden = !issue;
    }
    document.querySelector('#remote-target-group [data-i18n="missions.form_remote_target_hint"]').hidden = !!remoteIssue;
    document.getElementById('mission-save-btn').disabled = missionSaving ||
        (remote && (!!remoteIssue || !target.value)) || (needsInvasion && !!invasionIssue);
}

// A missing saved trigger filter must never silently become “any”.
async function loadInvasionData(mission) {
    const revision = ++invasionRevision;
    const selectors = Array.from(document.querySelectorAll('#trigger-egg_hatched select, #trigger-nest_cleared select'));
    selectors.forEach(select => { select.disabled = true; select.replaceChildren(); });
    invasionIssue = 'form_remote_target_loading';
    loadRemoteTargets(mission, revision);
    updateMissionAvailability();
    try {
        const responses = await Promise.all([fetch('/api/invasion/eggs'), fetch('/api/invasion/nests')]);
        const [eggs, nests] = await Promise.all(responses.map(resp => resp.json()));
        if (revision !== invasionRevision) return;
        if (!responses.every(resp => resp.ok)) {
            invasionIssue = [eggs, nests].some(body => /^Invasion Control is (?:disabled|not enabled)$/.test(body?.error))
                ? 'invasion_disabled' : 'invasion_unavailable';
            return;
        }
        const eggOptions = '<option value="">' + t('missions.trigger_egg_any') + '</option>' +
            (eggs.eggs || eggs || []).map(e => `<option value="${escapeAttr(e.id)}" data-name="${escapeAttr(e.name)}">${escapeHtml(e.name)}</option>`).join('');
        const nestOptions = '<option value="">' + t('missions.trigger_nest_any') + '</option>' +
            (nests.nests || nests || []).map(n => `<option value="${escapeAttr(n.id)}" data-name="${escapeAttr(n.name)}">${escapeHtml(n.name)}</option>`).join('');

        document.getElementById('egg-hatched-egg-select').innerHTML = eggOptions;
        document.getElementById('egg-hatched-nest-select').innerHTML = nestOptions;
        document.getElementById('nest-cleared-nest-select').innerHTML = nestOptions;
        const cfg = mission?.trigger_config;
        for (const select of selectors) {
            if (select.closest('.trigger-fields').id !== 'trigger-' + mission?.trigger_type) continue;
            const id = select.id === 'egg-hatched-egg-select' ? cfg?.egg_id : cfg?.nest_id;
            if (id) {
                select.value = id;
                if (!select.value) throw new Error('Missing Invasion filter');
            }
        }
        invasionIssue = '';
        selectors.forEach(select => { select.disabled = false; });
    } catch {
        if (revision === invasionRevision) invasionIssue = 'invasion_unavailable';
    } finally {
        if (revision === invasionRevision) updateMissionAvailability();
    }
}

async function loadRemoteTargets(selectedMission, revision) {
    const select = document.getElementById('remote-target-select');
    select.dataset.issue = 'form_remote_target_loading';
    select.replaceChildren(new Option(t('missions.form_remote_target_loading'), ''));
    try {
        const resp = await fetch('/api/missions/v2/remote-targets');
        if (!resp.ok) throw new Error();
        const data = await resp.json();
        if (revision !== invasionRevision) return;
        const remoteTargets = data.targets || [];
        select.dataset.issue = remoteTargets.length ? '' : 'form_remote_target_none';
        select.innerHTML = `<option value="">${t('missions.form_remote_target_placeholder')}</option>` +
            remoteTargets.map(target => {
                const label = `${target.nest_name || target.nest_id} · ${target.egg_name || target.egg_id}`;
                return `<option value="${escapeAttr(target.nest_id)}" data-egg-id="${escapeAttr(target.egg_id)}" data-nest-name="${escapeAttr(target.nest_name || '')}" data-egg-name="${escapeAttr(target.egg_name || '')}">${escapeHtml(label)}</option>`;
            }).join('');
        if (selectedMission?.remote_nest_id) {
            const index = Array.from(select.options).findIndex(opt => opt.value === selectedMission.remote_nest_id &&
                (!selectedMission.remote_egg_id || opt.dataset.eggId === selectedMission.remote_egg_id));
            select.selectedIndex = Math.max(0, index);
        }
    } catch {
        if (revision === invasionRevision) select.dataset.issue = 'form_remote_target_unavailable';
    } finally {
        if (revision === invasionRevision) {
            if (select.dataset.issue) select.replaceChildren(new Option(t('missions.' + select.dataset.issue), ''));
            updateMissionAvailability();
        }
    }
}

// Fill trigger config when editing
function fillTriggerConfig(cfg, type) {
    if (!cfg) return;

    document.getElementById('trigger-min-interval').value = cfg.min_interval_seconds || 0;

    switch (type) {
        case 'mission_completed':
            if (cfg.source_mission_id) {
                // Compare values instead of building a selector from the stored id.
                const radio = Array.from(document.querySelectorAll('input[name="source-mission"]'))
                    .find(input => input.value === String(cfg.source_mission_id));
                if (radio) {
                    radio.checked = true;
                    radio.closest('.mission-option').classList.add('selected');
                }
            }
            document.getElementById('require-success').checked = cfg.require_success || false;
            break;
        case 'email_received':
            document.getElementById('email-folder').value = cfg.email_folder || 'INBOX';
            document.getElementById('email-subject').value = cfg.email_subject_contains || '';
            document.getElementById('email-from').value = cfg.email_from_contains || '';
            break;
        case 'webhook':
            document.getElementById('webhook-select').value = cfg.webhook_id || '';
            break;
        case 'egg_hatched':
            document.getElementById('egg-hatched-egg-select').value = cfg.egg_id || '';
            document.getElementById('egg-hatched-nest-select').value = cfg.nest_id || '';
            break;
        case 'nest_cleared':
            document.getElementById('nest-cleared-nest-select').value = cfg.nest_id || '';
            break;
        case 'mqtt_message':
            document.getElementById('mqtt-topic').value = cfg.mqtt_topic || '';
            document.getElementById('mqtt-payload-contains').value = cfg.mqtt_payload_contains || '';
            document.getElementById('mqtt-min-interval').value = cfg.mqtt_min_interval_seconds || 0;
            break;
        case 'home_assistant_state':
            document.getElementById('ha-entity-id').value = cfg.ha_entity_id || '';
            document.getElementById('ha-state-equals').value = cfg.ha_state_equals || '';
            break;
        case 'device_connected':
            document.getElementById('device-connected-id').value = cfg.device_id || '';
            document.getElementById('device-connected-name').value = cfg.device_name || '';
            break;
        case 'device_disconnected':
            document.getElementById('device-disconnected-id').value = cfg.device_id || '';
            document.getElementById('device-disconnected-name').value = cfg.device_name || '';
            break;
        case 'fritzbox_call':
            document.getElementById('fritzbox-call-type').value = cfg.call_type || '';
            break;
        case 'planner_appointment_due':
            document.getElementById('planner-appointment-id').value = cfg.planner_appointment_id || '';
            document.getElementById('planner-title-contains').value = cfg.planner_title_contains || '';
            break;
        case 'planner_todo_overdue':
            document.getElementById('planner-todo-id').value = cfg.planner_todo_id || '';
            document.getElementById('planner-todo-title-contains').value = cfg.planner_title_contains || '';
            break;
        case 'planner_operational_issue':
            document.getElementById('planner-issue-source').value = cfg.planner_issue_source || '';
            document.getElementById('planner-issue-severity').value = cfg.planner_issue_severity || '';
            document.getElementById('planner-issue-title-contains').value = cfg.planner_title_contains || '';
            break;
    }
}

// Cheatsheet Picker
async function loadCheatsheetPicker(selectedIds = []) {
    const container = document.getElementById('cheatsheet-picker');
    try {
        const resp = await fetch('/api/cheatsheets?active=true&created_by=user');
        if (!resp.ok) throw new Error();
        const sheets = await resp.json();

        if (!sheets || sheets.length === 0) {
            container.innerHTML = `<div class="cheatsheet-picker-empty">${t('missions.form_cheatsheets_none')}</div>`;
            return;
        }

        container.innerHTML = sheets.map(s => {
            const checked = selectedIds.includes(s.id) ? 'checked' : '';
            const abstract = s.abstract ? `<div class="cheatsheet-picker-preview">${escapeHtml(s.abstract)}</div>` : '';
            return `<div class="cheatsheet-picker-item">
                <input type="checkbox" id="cs-${escapeAttr(s.id)}" value="${escapeAttr(s.id)}" ${checked}>
                <label for="cs-${escapeAttr(s.id)}">${escapeHtml(s.name)}${abstract}</label>
            </div>`;
        }).join('');
    } catch (e) {
        container.innerHTML = `<div class="cheatsheet-picker-empty">${t('missions.form_cheatsheets_none')}</div>`;
    }
}

function getSelectedCheatsheetIds() {
    const checks = document.querySelectorAll('#cheatsheet-picker input[type="checkbox"]:checked');
    return Array.from(checks).map(c => c.value);
}

// Save mission
async function saveMission() {
    const name = document.getElementById('mission-name').value.trim();
    const prompt = document.getElementById('mission-prompt').value.trim();

    if (!name || !prompt) {
        showToast(t('missions.toast_name_prompt_required'), 'error');
        return;
    }

    const checkedRadio = document.querySelector('input[name="exec-type"]:checked');
    if (!checkedRadio) {
        showToast(t('missions.toast_select_exec_type'), 'error');
        return;
    }
    const execType = checkedRadio.value;
    const runnerType = currentRunnerType();
    const mission = {
        name,
        prompt,
        priority: document.getElementById('mission-priority').value,
        execution_type: execType,
        runner_type: runnerType,
        enabled: true,
        locked: document.getElementById('mission-locked').checked,
        auto_prepare: document.getElementById('mission-auto-prepare').checked,
        cheatsheet_ids: getSelectedCheatsheetIds()
    };
    if (runnerType === 'remote') {
        const remoteSelect = document.getElementById('remote-target-select');
        const option = remoteSelect?.options[remoteSelect.selectedIndex];
        if (!remoteSelect?.value || !option?.dataset?.eggId) {
            showToast(t('missions.toast_select_remote_target'), 'error');
            return;
        }
        mission.remote_nest_id = remoteSelect.value;
        mission.remote_nest_name = option.dataset.nestName || '';
        mission.remote_egg_id = option.dataset.eggId;
        mission.remote_egg_name = option.dataset.eggName || '';
    }

    // Add execution-specific config
    if (execType === 'scheduled') {
        mission.schedule = document.getElementById('cron-schedule').value;
        mission.trigger_type = '';
        mission.trigger_config = null;
    } else if (execType === 'triggered') {
        const triggerType = document.querySelector('.trigger-type-btn.active')?.dataset.trigger;
        if (!triggerType) {
            showToast(t('missions.toast_select_trigger_type'), 'error');
            return;
        }
        mission.trigger_type = triggerType;
        mission.trigger_config = buildTriggerConfig(triggerType);
        mission.schedule = '';
    } else {
        // manual — clear both
        mission.schedule = '';
        mission.trigger_type = '';
        mission.trigger_config = null;
    }

    const saveButton = document.getElementById('mission-save-btn');
    if (saveButton?.disabled) return;
    missionSaving = true;
    updateMissionAvailability();
    try {
        const url = editingId ? `/api/missions/v2/${editingId}` : '/api/missions/v2';
        const method = editingId ? 'PUT' : 'POST';

        const send = (payload) => fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        let response = await send(mission);
        if (response.status === 409) {
            const problem = await response.json().catch(() => null);
            if (problem?.code !== 'mission_operator_confirmation_required') {
                throw new Error(problem?.error || response.statusText);
            }
            if (!await showConfirm(t('common.confirm_title'), problem.error)) return;
            response = await send({ ...mission, confirm_operator_command: true });
        }

        if (!response.ok) throw await requestError(response);

        showToast(editingId ? t('missions.toast_mission_updated') : t('missions.toast_mission_created'), 'success');
        closeModal('modal');
        loadData();
    } catch (err) {
        showToast(t('missions.toast_error_prefix') + err.message, 'error');
    } finally {
        missionSaving = false;
        updateMissionAvailability();
    }
}

function buildTriggerConfig(type) {
    const config = {};
    config.min_interval_seconds = parseInt(document.getElementById('trigger-min-interval').value || '0', 10) || 0;

    switch (type) {
        case 'mission_completed':
            const selectedMission = document.querySelector('input[name="source-mission"]:checked');
            if (selectedMission) {
                config.source_mission_id = selectedMission.value;
                config.source_mission_name = selectedMission.dataset.name;
            }
            config.require_success = document.getElementById('require-success').checked;
            break;
        case 'email_received':
            config.email_folder = document.getElementById('email-folder').value;
            config.email_subject_contains = document.getElementById('email-subject').value;
            config.email_from_contains = document.getElementById('email-from').value;
            break;
        case 'webhook': {
            const webhookSelect = document.getElementById('webhook-select');
            config.webhook_id = webhookSelect.value;
            config.webhook_slug = webhookSelect.options[webhookSelect.selectedIndex]?.dataset?.slug || '';
            break;
        }
        case 'egg_hatched': {
            const eggSel = document.getElementById('egg-hatched-egg-select');
            const nestSel = document.getElementById('egg-hatched-nest-select');
            config.egg_id = eggSel.value;
            config.egg_name = eggSel.options[eggSel.selectedIndex]?.dataset?.name || '';
            config.nest_id = nestSel.value;
            config.nest_name = nestSel.options[nestSel.selectedIndex]?.dataset?.name || '';
            break;
        }
        case 'nest_cleared': {
            const nestSel = document.getElementById('nest-cleared-nest-select');
            config.nest_id = nestSel.value;
            config.nest_name = nestSel.options[nestSel.selectedIndex]?.dataset?.name || '';
            break;
        }
        case 'mqtt_message': {
            config.mqtt_topic = document.getElementById('mqtt-topic').value.trim();
            config.mqtt_payload_contains = document.getElementById('mqtt-payload-contains').value.trim();
            config.mqtt_min_interval_seconds = parseInt(document.getElementById('mqtt-min-interval').value || '0', 10) || 0;
            break;
        }
        case 'home_assistant_state':
            config.ha_entity_id = document.getElementById('ha-entity-id').value.trim();
            config.ha_state_equals = document.getElementById('ha-state-equals').value.trim();
            break;
        case 'device_connected':
            config.device_id = document.getElementById('device-connected-id').value.trim();
            config.device_name = document.getElementById('device-connected-name').value.trim();
            break;
        case 'device_disconnected':
            config.device_id = document.getElementById('device-disconnected-id').value.trim();
            config.device_name = document.getElementById('device-disconnected-name').value.trim();
            break;
        case 'fritzbox_call':
            config.call_type = document.getElementById('fritzbox-call-type').value;
            break;
        case 'planner_appointment_due':
            config.planner_appointment_id = document.getElementById('planner-appointment-id').value.trim();
            config.planner_title_contains = document.getElementById('planner-title-contains').value.trim();
            break;
        case 'planner_todo_overdue':
            config.planner_todo_id = document.getElementById('planner-todo-id').value.trim();
            config.planner_title_contains = document.getElementById('planner-todo-title-contains').value.trim();
            break;
        case 'planner_operational_issue':
            config.planner_issue_source = document.getElementById('planner-issue-source').value.trim();
            config.planner_issue_severity = document.getElementById('planner-issue-severity').value;
            config.planner_title_contains = document.getElementById('planner-issue-title-contains').value.trim();
            break;
    }

    return config;
}

// Actions
async function runMission(id) {
    const mission = missions.find(m => m.id === id);
    const block = flowRunBlock(mission);
    if (block) {
        showToast(block, 'info');
        return;
    }
    try {
        const response = await fetch(`/api/missions/v2/${encodeURIComponent(id)}/run`, { method: 'POST' });
        if (!response.ok) throw await requestError(response);
        const data = await response.json().catch(() => ({}));
        if (missionIsFlow(mission)) {
            // A flow run is not queued here: EasyDrag starts it, lets it wait for a slot or skips it.
            showToast(t('missions.toast_flow_run_requested'), 'success');
        } else {
            const toastType = data.status === 'skipped' ? 'info' : 'success';
            showToast(toastForMissionDispatch(data), toastType);
        }
        loadData();
    } catch (err) {
        // A refused flow run (flows off, flow switched off or unpublished in the meantime) is explained calmly.
        const flowText = missionIsFlow(mission) ? flowRunErrorText(err) : '';
        if (flowText) {
            showToast(flowText, 'info');
            return;
        }
        showToast(t('missions.toast_error_prefix') + err.message, 'error');
    }
}

async function removeFromQueue(id) {
    try {
        const response = await fetch(`/api/missions/v2/${id}/queue`, { method: 'DELETE' });
        if (!response.ok) throw new Error(await response.text());
        showToast(t('missions.toast_removed_from_queue'), 'success');
        loadData();
    } catch (err) {
        showToast(t('missions.toast_error_prefix') + err.message, 'error');
    }
}

// isFlowMission explains that flows are edited in EasyDrag and reports whether id is one.
function isFlowMission(id) {
    const m = missions.find(x => x.id === id);
    if (!missionIsFlow(m)) return false;
    showToast(t('missions.flow_managed'), 'info');
    return true;
}

function editMission(id) {
    if (isFlowMission(id)) return;
    openMissionModal(id);
}

function duplicateMission(id) {
    if (isFlowMission(id)) return;
    const m = missions.find(x => x.id === id);
    if (!m) return;
    openMissionModal(null, m);
    document.getElementById('mission-name').value = m.name + ' (Copy)';
    document.getElementById('mission-prompt').value = m.prompt;
    document.getElementById('mission-priority').value = m.priority;
    document.getElementById('mission-locked').checked = false;
    document.getElementById('mission-auto-prepare').checked = m.auto_prepare || false;
    selectRunnerType(m.runner_type || 'local');
    selectExecType(m.execution_type);
    if (m.execution_type === 'scheduled') {
        document.getElementById('cron-schedule').value = m.schedule || '';
        syncCronPreset(m.schedule || '');
    } else if (m.execution_type === 'triggered') {
        selectTriggerType(m.trigger_type);
        fillTriggerConfig(m.trigger_config, m.trigger_type);
    }
    // Copy cheatsheet selections
    if (m.cheatsheet_ids && m.cheatsheet_ids.length) {
        loadCheatsheetPicker(m.cheatsheet_ids);
    }
}

async function deleteMission(id) {
    const mission = missions.find(m => m.id === id);
    if (!mission) return;

    // Deleting a flow mission deletes its EasyDrag flow too (Service.DeleteFlowForMission).
    const confirmed = missionIsFlow(mission)
        ? await showConfirm(t('common.confirm_title'), t('missions.confirm_delete_flow', { name: mission.name }))
        : await showConfirm(t('common.confirm_title'), t('missions.confirm_delete', { name: mission.name }));
    if (!confirmed) {
        return;
    }

    try {
        const response = await fetch(`/api/missions/v2/${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (!response.ok) throw await requestError(response);
        showToast(t('missions.toast_mission_deleted'), 'success');
        loadData();
    } catch (err) {
        const detail = err?.message || '';
        const isRemoteMission = mission.runner_type === 'remote' || !!mission.remote_nest_id;
        const canForceDelete = isRemoteMission && /not connected|remote nest|timed out/i.test(detail);
        if (canForceDelete) {
            const forceConfirmed = await showConfirm(
                t('common.confirm_title'),
                t('missions.confirm_force_delete_remote', { name: mission.name })
            );
            if (!forceConfirmed) {
                return;
            }
            try {
                const forceResponse = await fetch(`/api/missions/v2/${encodeURIComponent(id)}?force=true`, { method: 'DELETE' });
                if (!forceResponse.ok) throw await requestError(forceResponse);
                showToast(t('missions.toast_mission_deleted'), 'success');
                loadData();
                return;
            } catch (forceErr) {
                showToast(t('missions.toast_error_prefix') + forceErr.message, 'error');
                return;
            }
        }
        showToast(t('missions.toast_error_prefix') + err.message, 'error');
    }
}

// Helpers
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function escapeAttr(s) {
    return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

// hasTime reports whether a time from the server is set: Go sends its zero time
// ("0001-01-01T00:00:00Z") for a mission that never ran, not an empty value.
function hasTime(isoString) {
    return !!isoString && Date.parse(isoString) > 0;
}

function formatTime(isoString) {
    if (!hasTime(isoString)) return t('missions.time_never');
    const date = new Date(isoString);
    const now = new Date();
    const diff = now - date;

    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return t('missions.time_just_now');
    if (minutes < 60) return t('missions.time_minutes_ago', { n: minutes });
    if (hours < 24) return t('missions.time_hours_ago', { n: hours });
    if (days < 7) return t('missions.time_days_ago', { n: days });
    return date.toLocaleDateString(document.documentElement.lang || 'de-DE');
}

// ═══════════════════════════════════════════════════════════════
// MISSION PREPARATION
// ═══════════════════════════════════════════════════════════════

function renderPrepBadge(mission) {
    // Preparation belongs to agent missions; a flow shows no preparation state.
    if (missionIsFlow(mission)) return '';
    const status = mission.preparation_status;
    if (!status || status === 'none') return '';
    const label = t('missions.prep_status_' + status);
    return `<span class="badge badge-prep-${escapeAttr(status)}">${escapeHtml(label)}</span>`;
}

function renderPrepButton(mission, isRunning) {
    // Preparation belongs to agent missions; flows have no prompt to prepare.
    if (missionIsFlow(mission)) return '';
    const status = mission.preparation_status || 'none';
    const isPreparing = status === 'preparing';
    const mid = escapeAttr(mission.id);

    if (status === 'prepared') {
    return `<button class="mc-btn" data-mission-action="view-prepared" data-mission-id="${mid}" title="${t('missions.prep_view_title')}">${pwIcon('info')}</button>` +
               `<button class="mc-btn" data-mission-action="invalidate-prepared" data-mission-id="${mid}" title="${t('missions.prep_btn_invalidate')}">${pwIcon('refresh')}</button>`;
    }
    return `<button class="mc-btn" data-mission-action="prepare" data-mission-id="${mid}" title="${t('missions.prep_btn_prepare')}" ${isPreparing || isRunning ? 'disabled' : ''}>${pwIcon('settings')}</button>`;
}

async function prepareMission(id) {
    try {
        const response = await fetch(`/api/missions/v2/${id}/prepare`, { method: 'POST' });
        if (!response.ok) throw new Error(await response.text());
        showToast(t('missions.prep_toast_started'), 'success');
        loadData();
    } catch (err) {
        showToast(t('missions.prep_toast_error') + ': ' + err.message, 'error');
    }
}

async function invalidatePreparation(id) {
    try {
        const response = await fetch(`/api/missions/v2/${id}/prepared`, { method: 'DELETE' });
        if (!response.ok) throw new Error(await response.text());
        showToast(t('missions.prep_toast_invalidated'), 'success');
        loadData();
    } catch (err) {
        showToast(t('missions.prep_toast_error') + ': ' + err.message, 'error');
    }
}

async function viewPreparedContext(id) {
    try {
        const response = await fetch(`/api/missions/v2/${id}/prepared`);
        if (!response.ok) throw new Error(await response.text());
        const data = await response.json();
        document.getElementById('prep-modal-title').textContent = t('missions.prep_view_title');
        let content = '';
        if (data.analysis) {
            const a = data.analysis;
            if (a.summary) content += a.summary + '\n\n';
            if (a.essential_tools && a.essential_tools.length) {
                content += '── Tools ──\n';
                a.essential_tools.forEach(tool => { content += `• ${tool.tool_name}: ${tool.purpose}\n`; });
                content += '\n';
            }
            if (a.step_plan && a.step_plan.length) {
                content += '── Steps ──\n';
                a.step_plan.forEach((s, i) => { content += `${i+1}. ${s.action}${s.expectation ? ' — ' + s.expectation : ''}\n`; });
                content += '\n';
            }
            if (a.pitfalls && a.pitfalls.length) {
                content += '── Pitfalls ──\n';
                a.pitfalls.forEach(p => { content += `! ${p.risk}${p.mitigation ? ' → ' + p.mitigation : ''}\n`; });
                content += '\n';
            }
            if (data.confidence) content += `${t('missions.prep_confidence')}: ${Math.round(data.confidence * 100)}%\n`;
        } else {
            content = JSON.stringify(data, null, 2);
        }
        document.getElementById('prep-context-body').textContent = content;
        openModal('prep-modal');
    } catch (err) {
        showToast(t('missions.prep_toast_error') + ': ' + err.message, 'error');
    }
}
