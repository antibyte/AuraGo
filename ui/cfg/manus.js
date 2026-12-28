// cfg/manus.js - Native Manus v2 task integration

const manusCatalogState = {
    projects: [],
    connectors: [],
    skills: [],
    globalSkills: [],
    projectSkills: {},
    projectSkillErrors: {},
    errors: {},
    loading: false,
    actionsEnabled: false,
    lastProbeStatus: null,
    probeSequence: 0,
    probeController: null,
    observedDraftFingerprint: ''
};

function manusConfig() {
    configData.manus = configData.manus || {};
    const cfg = configData.manus;
    if (cfg.enabled === undefined) cfg.enabled = false;
    if (cfg.read_only === undefined) cfg.read_only = true;
    ['allow_create_tasks', 'allow_send_messages', 'allow_stop_tasks', 'allow_file_uploads', 'allow_file_downloads'].forEach(key => {
        if (cfg[key] === undefined) cfg[key] = false;
    });
    ['allowed_project_ids', 'allowed_connector_ids', 'allowed_skill_ids'].forEach(key => {
        if (!Array.isArray(cfg[key])) cfg[key] = [];
    });
    if (!cfg.default_agent_profile) cfg.default_agent_profile = 'manus-1.6';
    if (cfg.default_locale === undefined) cfg.default_locale = '';
    if (!cfg.request_timeout_seconds) cfg.request_timeout_seconds = 60;
    if (!cfg.poll_interval_seconds) cfg.poll_interval_seconds = 5;
    if (!cfg.max_wait_seconds) cfg.max_wait_seconds = 60;
    if (!cfg.max_result_bytes) cfg.max_result_bytes = 262144;
    if (!cfg.max_file_size_mb) cfg.max_file_size_mb = 20;
    return cfg;
}

async function renderManusSection(section) {
    manusInvalidateProbe(false);
    const cfg = manusConfig();
    manusCatalogState.actionsEnabled = false;
    const actionsDisabled = ' disabled';
    let html = '<div class="cfg-section active">';
    html += '<div class="section-header">' + section.label + '</div>';
    html += '<div class="section-desc">' + section.desc + '</div>';
    html += cfgStatusBanner.html('manus-status-banner', 'checking', { detail: t('config.manus.status_loading') });
    html += '<div class="cfg-actions-row manus-actions-row"><button class="btn-save cfg-test-btn" id="manus-test-btn" data-config-action-draft="true" onclick="manusTestConnection()">' + t('config.manus.test_connection') + '</button>';
    html += '<button class="btn-save btn-secondary" id="manus-load-catalogs-btn" data-config-action-draft="false" onclick="manusLoadCatalogs(true)"' + actionsDisabled + '>' + t('config.manus.load_catalogs') + '</button>';
    html += cfgActionResult.html('manus-test-result') + cfgActionResult.html('manus-catalog-result') + '</div>';

    html += manusToggle('manus.enabled', cfg.enabled, 'config.manus.enabled', 'help.manus.enabled', false);
    html += '<div class="field-group"><div class="field-label">' + t('config.manus.api_key') + '</div><div class="field-help">' + t('help.manus.api_key') + '</div>';
    html += '<div class="cfg-secret-row"><div class="password-wrap cfg-password-input">';
    html += '<input class="field-input cfg-secret-input" type="password" id="manus-api-key" data-path="manus.api_key" value="" placeholder="' + escapeAttr(cfg.configured ? t('config.manus.api_key_existing') : t('config.manus.api_key_placeholder')) + '" autocomplete="off">';
    html += '<button type="button" class="password-toggle" data-visible="false" onclick="togglePassword(this)">' + EYE_OPEN_SVG + '</button></div>';
    html += '</div></div>';

    html += '<div class="field-grid two-cols">';
    html += manusProfileSelect(cfg.default_agent_profile);
    html += manusText('default_locale', 'config.manus.default_locale', 'help.manus.default_locale', cfg.default_locale);
    html += manusNumber('request_timeout_seconds', 'config.manus.request_timeout_seconds', 'help.manus.request_timeout_seconds', cfg.request_timeout_seconds, 1, 300);
    html += manusNumber('poll_interval_seconds', 'config.manus.poll_interval_seconds', 'help.manus.poll_interval_seconds', cfg.poll_interval_seconds, 1, 60);
    html += manusNumber('max_wait_seconds', 'config.manus.max_wait_seconds', 'help.manus.max_wait_seconds', cfg.max_wait_seconds, 1, 60);
    html += manusNumber('max_result_bytes', 'config.manus.max_result_bytes', 'help.manus.max_result_bytes', cfg.max_result_bytes, 1024, 10485760);
    html += manusNumber('max_file_size_mb', 'config.manus.max_file_size_mb', 'help.manus.max_file_size_mb', cfg.max_file_size_mb, 1, 100);
    html += '</div>';

    html += '<div class="field-group-title cfg-group-title-top">' + t('config.manus.permissions_title') + '</div>';
    html += '<div class="field-group-desc">' + t('config.manus.permissions_desc') + '</div><div class="field-grid two-cols">';
    html += manusToggle('manus.read_only', cfg.read_only, 'config.manus.read_only', 'help.manus.read_only', false);
    html += manusToggle('manus.allow_create_tasks', cfg.allow_create_tasks, 'config.manus.allow_create_tasks', 'help.manus.allow_create_tasks', true);
    html += manusToggle('manus.allow_send_messages', cfg.allow_send_messages, 'config.manus.allow_send_messages', 'help.manus.allow_send_messages', true);
    html += manusToggle('manus.allow_stop_tasks', cfg.allow_stop_tasks, 'config.manus.allow_stop_tasks', 'help.manus.allow_stop_tasks', true);
    html += manusToggle('manus.allow_file_uploads', cfg.allow_file_uploads, 'config.manus.allow_file_uploads', 'help.manus.allow_file_uploads', true);
    html += manusToggle('manus.allow_file_downloads', cfg.allow_file_downloads, 'config.manus.allow_file_downloads', 'help.manus.allow_file_downloads', true);
    html += '</div>';

    html += '<div class="field-group-title cfg-group-title-top">' + t('config.manus.allowlists_title') + '</div>';
    html += '<div class="field-group-desc">' + t('config.manus.allowlists_desc') + '</div>';
    html += manusCatalogGroup('projects', 'allowed_project_ids', 'config.manus.allowed_projects', 'help.manus.allowed_projects', cfg.allowed_project_ids);
    html += manusCatalogGroup('connectors', 'allowed_connector_ids', 'config.manus.allowed_connectors', 'help.manus.allowed_connectors', cfg.allowed_connector_ids);
    html += manusCatalogGroup('skills', 'allowed_skill_ids', 'config.manus.allowed_skills', 'help.manus.allowed_skills', cfg.allowed_skill_ids);
    html += '<div class="cfg-note-banner cfg-note-banner-warning manus-default-skills-note">' + t('config.manus.default_skills_note') + '</div></div>';

    document.getElementById('content').innerHTML = html;
    manusWatchDraftChanges();
    attachChangeListeners();
    manusCatalogState.observedDraftFingerprint = JSON.stringify(cfgDraftPatch(['manus']));
    await manusRefreshStatus();
}

function manusInvalidateProbe(draftChanged) {
    manusCatalogState.probeSequence += 1;
    if (manusCatalogState.probeController) {
        manusCatalogState.probeController.abort();
        manusCatalogState.probeController = null;
    }
    manusCatalogState.lastProbeStatus = null;
    if (!draftChanged) return;
    const status = { state: 'unknown', detail: t('config.manus.status_draft_changed') };
    manusCatalogState.lastProbeStatus = status;
    const banner = document.getElementById('manus-status-banner');
    if (banner) cfgStatusBanner(banner, status.state, { detail: status.detail });
    const result = document.getElementById('manus-test-result');
    if (result) {
        const freshResult = result.cloneNode(false);
        freshResult.textContent = '';
        delete freshResult.dataset.state;
        freshResult.classList.remove('is-success', 'is-warning', 'is-danger');
        result.replaceWith(freshResult);
    }
}

function manusWatchDraftChanges() {
    const content = document.getElementById('content');
    if (!content || content.dataset.manusProbeWatch === 'true') return;
    content.dataset.manusProbeWatch = 'true';
    const invalidate = event => {
        const target = event.target;
        if (!target || typeof target.matches !== 'function' || !target.matches('[data-path^="manus."]')) return;
        queueMicrotask(() => {
            const fingerprint = JSON.stringify(cfgDraftPatch(['manus']));
            if (fingerprint === manusCatalogState.observedDraftFingerprint) return;
            manusCatalogState.observedDraftFingerprint = fingerprint;
            manusInvalidateProbe(true);
        });
    };
    content.addEventListener('input', invalidate, true);
    content.addEventListener('change', invalidate, true);
}

function manusSetActionAvailability(enabled) {
    manusCatalogState.actionsEnabled = enabled === true;
    // Only the catalog loader needs the saved, ready service; the connection test runs with the draft.
    ['manus-load-catalogs-btn'].forEach(id => {
        const button = document.getElementById(id);
        if (button) button.disabled = !manusCatalogState.actionsEnabled;
    });
}

function manusToggle(path, enabled, labelKey, helpKey, dangerous) {
    const handler = path === 'manus.read_only' ? 'manusToggleReadOnly(this)' : (dangerous ? 'manusTogglePolicy(this)' : 'toggleBool(this)');
    return '<div class="field-group"><div class="field-label">' + t(labelKey) + '</div><div class="field-help">' + t(helpKey) + '</div>' +
        '<div class="toggle-wrap"><div class="toggle' + (enabled ? ' on' : '') + '" data-path="' + path + '" onclick="' + handler + '"></div><span class="toggle-label">' + (enabled ? t('config.toggle.active') : t('config.toggle.inactive')) + '</span></div></div>';
}

async function manusToggleReadOnly(el) {
    if (!el) return;
    if (!el.classList.contains('on')) {
        toggleBool(el);
        return;
    }
    const allowed = await showConfirm(t('config.manus.read_only_disable_confirm_title'), t('config.manus.read_only_disable_confirm'));
    if (allowed) toggleBool(el);
}

async function manusTogglePolicy(el) {
    if (!el || el.classList.contains('on')) { if (el) toggleBool(el); return; }
    const allowed = await showConfirm(t('config.manus.danger_confirm_title'), t('config.manus.danger_confirm'));
    if (allowed) toggleBool(el);
}

function manusProfileSelect(value) {
    const profiles = ['manus-1.6', 'manus-1.6-lite', 'manus-1.6-max'];
    return '<div class="field-group"><div class="field-label">' + t('config.manus.default_agent_profile') + '</div><div class="field-help">' + t('help.manus.default_agent_profile') + '</div>' +
        '<select class="field-select" data-path="manus.default_agent_profile">' + profiles.map(profile => '<option value="' + profile + '"' + (profile === value ? ' selected' : '') + '>' + profile + '</option>').join('') + '</select></div>';
}

function manusText(key, labelKey, helpKey, value) {
    return '<div class="field-group"><div class="field-label">' + t(labelKey) + '</div><div class="field-help">' + t(helpKey) + '</div><input class="field-input" type="text" data-path="manus.' + key + '" value="' + escapeAttr(value || '') + '"></div>';
}

function manusNumber(key, labelKey, helpKey, value, min, max) {
    return '<div class="field-group"><div class="field-label">' + t(labelKey) + '</div><div class="field-help">' + t(helpKey) + '</div><input class="field-input" type="number" min="' + min + '" max="' + max + '" data-path="manus.' + key + '" value="' + escapeAttr(value) + '"></div>';
}

function manusCatalogGroup(kind, configKey, labelKey, helpKey, selected) {
    return '<div class="field-group manus-catalog-group"><div class="field-label">' + t(labelKey) + '</div><div class="field-help">' + t(helpKey) + '</div>' +
        '<input class="field-input is-hidden" type="text" data-type="array" data-path="manus.' + configKey + '" value="' + escapeAttr((selected || []).join(', ')) + '">' +
        '<div id="manus-' + kind + '-catalog" class="manus-catalog-list"><span class="manus-catalog-empty">' + t('config.manus.catalog_not_loaded') + '</span></div></div>';
}

async function manusRefreshStatus() {
    const banner = document.getElementById('manus-status-banner');
    if (!banner) return;
    // Times out to "unknown" with a retry instead of hanging on "checking".
    const result = await cfgStatusBanner.check(banner, signal => fetch('/api/manus/status', { signal }), data => {
        if (!data || typeof data !== 'object') return null;
        manusConfig().configured = !!data.configured;
        manusSetActionAvailability(data.status === 'ready');
        if (manusCatalogState.lastProbeStatus) return manusCatalogState.lastProbeStatus;
        const state = data.status || 'error';
        const bannerState = state === 'ready' ? 'degraded' : (state === 'disabled' ? 'off' : (state === 'missing_key' ? 'unconfigured' : 'degraded'));
        return { state: bannerState, detail: t('config.manus.status_' + state) };
    }, { checkingDetail: t('config.manus.status_loading'), retry: manusRefreshStatus });
    if (result && (result.state === 'error' || result.state === 'unknown')) manusSetActionAvailability(false);
}

// Tests with the values typed in; the key follows the draft (the stored one when the field is empty).
async function manusTestConnection() {
    const btn = document.getElementById('manus-test-btn');
    let probeSequence = 0;
    let submittedDraftFingerprint = '';
    const outcome = await cfgActionResult(btn, async () => {
        probeSequence = ++manusCatalogState.probeSequence;
        const submittedDraft = cfgDraftPatch(['manus']);
        submittedDraftFingerprint = JSON.stringify(submittedDraft);
        manusCatalogState.observedDraftFingerprint = submittedDraftFingerprint;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        manusCatalogState.probeController = controller;
        const banner = document.getElementById('manus-status-banner');
        const pending = { state: 'checking', detail: t('config.manus.testing') };
        manusCatalogState.lastProbeStatus = pending;
        if (banner) cfgStatusBanner(banner, pending.state, { detail: pending.detail });
        try {
            const resp = await fetch('/api/manus/test', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ draft: submittedDraft }),
                ...(controller ? { signal: controller.signal } : {})
            });
            if (resp.ok && manusCatalogState.actionsEnabled) await manusLoadCatalogs(false);
            return resp;
        } finally {
            if (manusCatalogState.probeController === controller) manusCatalogState.probeController = null;
        }
    }, {
        target: 'manus-test-result',
        pending: t('config.manus.testing'),
        success: o => {
            const credits = o.body && o.body.credits && (o.body.credits.total_credits ?? o.body.credits.available_credits ?? o.body.credits.credits);
            return t('config.manus.test_ok') + (credits === undefined ? '' : ' · ' + t('config.manus.credits', { count: credits }));
        },
        failure: t('config.manus.test_failed') + ':'
    });
    if (!probeSequence || outcome.skipped || probeSequence !== manusCatalogState.probeSequence) return outcome;
    if (JSON.stringify(cfgDraftPatch(['manus'])) !== submittedDraftFingerprint) {
        manusCatalogState.observedDraftFingerprint = JSON.stringify(cfgDraftPatch(['manus']));
        manusInvalidateProbe(true);
        return outcome;
    }

    const state = outcome.state === 'success' ? 'connected' : (outcome.state === 'warning' ? 'degraded' : 'error');
    const detail = outcome.state === 'success'
        ? t('config.manus.test_ok')
        : (outcome.reason ? t('config.manus.test_failed') + ': ' + outcome.reason : t('config.manus.test_failed'));
    const latest = { state, detail };
    manusCatalogState.lastProbeStatus = latest;
    const banner = document.getElementById('manus-status-banner');
    if (banner) cfgStatusBanner(banner, state, { detail });
    return outcome;
}

async function manusLoadCatalogs(showErrors) {
    if (manusCatalogState.loading) return;
    const button = document.getElementById('manus-load-catalogs-btn');
    if (!showErrors || !button) return manusLoadCatalogsRun(showErrors);
    return cfgActionResult(button, () => manusLoadCatalogsRun(true), {
        target: 'manus-catalog-result',
        pending: t('config.common.loading'),
        success: t('config.feedback.done'),
        failure: t('config.manus.catalog_load_failed')
    });
}

async function manusLoadCatalogsRun(showErrors) {
    manusCatalogState.loading = true;
    const loadButton = document.getElementById('manus-load-catalogs-btn');
    if (loadButton) loadButton.disabled = true;
    let failure = null;
    try {
        const catalogs = [
            { kind: 'projects', stateKey: 'projects', url: '/api/manus/projects' },
            { kind: 'connectors', stateKey: 'connectors', url: '/api/manus/connectors' },
            { kind: 'skills', stateKey: 'globalSkills', url: '/api/manus/skills' }
        ];
        const results = await Promise.allSettled(catalogs.map(catalog => manusFetchCatalog(catalog.url)));
        let firstError = null;
        results.forEach((result, index) => {
            const catalog = catalogs[index];
            if (result.status === 'fulfilled') {
                manusCatalogState[catalog.stateKey] = result.value;
                delete manusCatalogState.errors[catalog.kind];
                if (catalog.kind === 'projects') {
                    manusCatalogState.projectSkills = {};
                    manusCatalogState.projectSkillErrors = {};
                }
                return;
            }
            const message = result.reason && result.reason.message ? result.reason.message : t('config.manus.catalog_load_failed');
            manusCatalogState.errors[catalog.kind] = message;
            if (!firstError) firstError = result.reason;
        });
        manusRefreshSkillCatalog();
        const cfg = manusConfig();
        await manusLoadProjectSkills(cfg.allowed_project_ids, showErrors);
        manusRenderCatalogs();
        if (firstError) failure = firstError;
    } catch (error) {
        failure = error;
    } finally {
        manusCatalogState.loading = false;
        if (loadButton) loadButton.disabled = !manusCatalogState.actionsEnabled;
    }
    // The result line next to the button carries the reason (cfgActionResult in manusLoadCatalogs).
    return failure ? { status: 'error', message: failure.message || t('config.common.error') } : { status: 'ok' };
}

async function manusFetchCatalog(url) {
    const resp = await fetch(url);
    const payload = await resp.json().catch(() => ({}));
    if (!resp.ok) {
        const message = payload.error || payload.message || t('config.manus.catalog_load_failed');
        throw new Error(message + ' (HTTP ' + resp.status + ')');
    }
    return Array.isArray(payload.items) ? payload.items : [];
}

async function manusLoadProjectSkills(projectIDs, showErrors) {
    const pending = Array.from(new Set((projectIDs || []).map(String).map(id => id.trim()).filter(Boolean)))
        .filter(projectID => !Object.prototype.hasOwnProperty.call(manusCatalogState.projectSkills, projectID));
    if (!pending.length) return;
    const results = await Promise.all(pending.map(async projectID => {
        try {
            const resp = await fetch('/api/manus/skills?project_id=' + encodeURIComponent(projectID));
            const payload = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(payload.error || payload.message || t('config.manus.catalog_load_failed'));
            return { projectID, items: payload.items || [] };
        } catch (error) {
            return { projectID, error };
        }
    }));
    let firstError = null;
    results.forEach(result => {
        if (result.error) {
            manusCatalogState.projectSkillErrors[result.projectID] = result.error.message || t('config.manus.catalog_load_failed');
            if (!firstError) firstError = result.error;
            return;
        }
        manusCatalogState.projectSkills[result.projectID] = result.items;
        delete manusCatalogState.projectSkillErrors[result.projectID];
    });
    manusRefreshSkillCatalog();
    manusRenderCatalog('skills', 'allowed_skill_ids', manusConfig().allowed_skill_ids);
    if (firstError && showErrors) {
        showToast(t('config.manus.catalog_load_failed') + ': ' + (firstError.message || t('config.common.error')), 'error');
    }
}

function manusRefreshSkillCatalog() {
    const byID = new Map();
    const addItems = items => (items || []).forEach(item => {
        const id = String(item && item.id || '').trim();
        if (id && !byID.has(id)) byID.set(id, item);
    });
    addItems(manusCatalogState.globalSkills);
    Object.values(manusCatalogState.projectSkills).forEach(addItems);
    manusCatalogState.skills = Array.from(byID.values());
}

function manusRenderCatalogs() {
    const cfg = manusConfig();
    manusRenderCatalog('projects', 'allowed_project_ids', cfg.allowed_project_ids);
    manusRenderCatalog('connectors', 'allowed_connector_ids', cfg.allowed_connector_ids);
    manusRenderCatalog('skills', 'allowed_skill_ids', cfg.allowed_skill_ids);
}

function manusRenderCatalog(kind, configKey, selectedIDs) {
    const container = document.getElementById('manus-' + kind + '-catalog');
    if (!container) return;
    const items = manusCatalogState[kind] || [];
    const selected = new Set((selectedIDs || []).map(String));
    const projectError = kind === 'skills' ? Object.values(manusCatalogState.projectSkillErrors)[0] : '';
    const error = manusCatalogState.errors[kind] || projectError;
    const errorHTML = error
        ? '<div class="manus-catalog-error"><span>' + escapeHtml(t('config.manus.catalog_load_failed') + ': ' + error) + '</span><button type="button" class="btn-save btn-secondary" onclick="manusLoadCatalogs(true)">' + t('config.manus.load_catalogs') + '</button></div>'
        : '';
    if (!items.length) {
        container.innerHTML = errorHTML || '<span class="manus-catalog-empty">' + t('config.manus.catalog_empty') + '</span>';
        return;
    }
    container.innerHTML = errorHTML + items.map(item => {
        const id = String(item.id || '');
        const name = String(item.name || id);
        const description = String(item.description || item.instruction || item.category || '');
        const active = selected.has(id);
        return '<button type="button" class="manus-catalog-item' + (active ? ' is-selected' : '') + '" onclick="manusToggleCatalogItem(' + manusJSArg(kind) + ', ' + manusJSArg(configKey) + ', ' + manusJSArg(id) + ')" aria-pressed="' + active + '"><strong>' + escapeHtml(name) + '</strong><small>' + escapeHtml(description || id) + '</small></button>';
    }).join('');
}

function manusJSArg(value) {
    return escapeAttr(JSON.stringify(String(value || '')));
}

async function manusToggleCatalogItem(kind, configKey, id) {
    const cfg = manusConfig();
    const current = new Set((cfg[configKey] || []).map(String));
    const wasSelected = current.has(id);
    if (wasSelected) current.delete(id); else current.add(id);
    cfg[configKey] = Array.from(current);
    const input = document.querySelector('[data-path="manus.' + configKey + '"]');
    if (input) input.value = cfg[configKey].join(', ');
    markDirty();
    manusRenderCatalog(kind, configKey, cfg[configKey]);
    if (kind === 'projects' && !wasSelected) {
        await manusLoadProjectSkills([id], true);
    }
}

document.addEventListener('aurago:config-saved', () => {
    if (document.getElementById('manus-status-banner')) {
        void manusRefreshStatus();
    }
});
