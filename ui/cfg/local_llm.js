// cfg/local_llm.js — Managed local test/fallback models

let _localLLMSection = null;
let _localLLMStatus = null;
let _localLLMPollTimer = null;
let _localLLMInstallPending = false;

function localLLMEnsureData() {
    if (!configData.local_llm) configData.local_llm = {};
    const data = configData.local_llm;
    if (!data.model_family) data.model_family = 'qwen';
    if (!data.backend) data.backend = 'auto';
    if (!data.model_variant) data.model_variant = data.model_family === 'ling' ? 'q4_k_l' : 'q4_k_m';
    if (!data.mtp) data.mtp = 'off';
    if (!data.context_size || Number(data.context_size) === 2048 || Number(data.context_size) === 8192) {
        data.context_size = data.model_family === 'spark' ? 65536 : 16384;
    }
    if (!data.idle_timeout_minutes) data.idle_timeout_minutes = 15;
    if (!data.listen_port) data.listen_port = 18081;
    return data;
}

function renderLocalLLMSection(section) {
    if (section) _localLLMSection = section;
    section = section || _localLLMSection;
    const data = localLLMEnsureData();
    const ling = data.model_family === 'ling';
    const spark = data.model_family === 'spark';
    const status = _localLLMStatus || {};
    const providers = configGeneralProviders((configData.providers || []).filter(provider => provider && provider.id && provider.id !== 'aurago-qwen-local'));
    const displayedRole = data.enabled === false ? 'test_only' : (status.role || 'test_only');
    const selectedRegular = localLLMRegularProvider(displayedRole, providers);

    let html = '<div class="cfg-section active">';
    html += '<div class="section-header">' + t('config.refresh.local_models') + '</div>';
    html += '<div class="section-desc">' + section.desc + '</div>';
    html += '<div class="cfg-note-banner cfg-note-banner-warning"><strong>' + t('config.local_llm.purpose_title') + '</strong><br>' + t('config.local_llm.purpose') + '</div>';

    html += '<div class="cfg-group-title">' + t('config.refresh.model') + '</div>';
    html += localLLMEnabledToggle(data.enabled === true, 'config.local_llm.enabled');
    html += '<div class="field-grid two-cols">';
    html += localLLMSelect('local_llm.model_family', data.model_family, 'config.local_llm.model_family', [
        ['qwen', 'AuraGo-Qwen'], ['ling', 'AuraGo-Ling'], ['spark', 'AuraGo-Spark (' + t('config.local_llm.experimental') + ')']
    ]);
    html += localLLMSelect('local_llm.backend', data.backend, 'config.local_llm.backend', [
        ['auto', t('config.local_llm.backend_auto')], ['cuda', 'CUDA'], ['sycl', 'SYCL / Intel Arc'],
        ['vulkan', 'Vulkan'], ['cpu', 'CPU (' + t('config.local_llm.experimental') + ')']
    ]);
    html += localLLMSelect('local_llm.model_variant', data.model_variant, 'config.local_llm.model_variant', spark ? [['q4_k_m', 'Q4_K_M · ' + t('config.local_llm.size_gib', { size: '2.42' })]] : ling ? [['q4_k_l', 'Q4_K_L · ' + t('config.local_llm.size_gib', { size: '4.75' })]] : [
        ['q4_k_m', 'Q4_K_M · ' + t('config.local_llm.size_gib', { size: '2.59' })], ['q8_0', 'Q8_0 · ' + t('config.local_llm.size_gib', { size: '4.29' })]
    ]);
    html += localLLMSelect('local_llm.context_size', String(data.context_size), 'config.local_llm.context_size', spark ? [['65536', '64K']] : ling ? [['16384', '16K']] : [
        ['16384', '16K'], ['32768', '32K']
    ], 'number');
    html += '</div>';
    html += localLLMSelect('local_llm.mtp', data.mtp, 'config.local_llm.mtp', ling || spark ? [['off', t('config.local_llm.mtp_off')]] : [
        ['off', t('config.local_llm.mtp_off')], ['auto', t('config.local_llm.mtp_auto')],
        ['mtp2', 'MTP-2 (' + t('config.local_llm.experimental') + ')']
    ]);
    if (!ling && !spark) html += '<div class="field-help">' + t('config.local_llm.mtp_storage_note') + '</div>';
    html += '<div class="field-help">' + t(spark ? 'config.local_llm.spark_quality' : ling ? 'config.local_llm.ling_quality' : 'config.local_llm.quality') + '</div>';
    html += '<div class="cfg-group-title">' + t('config.refresh.runtime') + '</div>';
    html += '<div class="cfg-note-banner cfg-note-banner-info">' + t('config.local_llm.hardware') + '</div>';
    html += localLLMNumber('local_llm.idle_timeout_minutes', data.idle_timeout_minutes, 'config.local_llm.idle_timeout', 1, 1440);
    if (typeof isDockerRuntime !== 'function' || !isDockerRuntime()) {
        html += localLLMNumber('local_llm.listen_port', data.listen_port, 'config.local_llm.listen_port', 1, 65535);
    }
    html += '<div class="field-help">' + t('config.local_llm.storage_note') + '</div>';

    html += '<h3 class="cfg-subheading">' + t('config.local_llm.compatibility') + '</h3>';
    html += cfgStatusBanner.html('local-llm-status', localLLMBannerState(status), { detail: localLLMStatusText(status) });
    html += localLLMPromptCacheStatus(status);
    if (status.acknowledgement_required) {
        html += '<div class="cfg-note-banner cfg-note-banner-warning">' + t('config.local_llm.ack_warning') + '</div>';
        html += '<button type="button" class="btn-secondary" data-local-llm-saved-action data-local-llm-ack data-policy-disabled="false" onclick="localLLMAcknowledge()">' + t('config.local_llm.ack') + '</button>';
    }
    html += '<div class="field-group">';
    html += '<div class="cfg-actions-row cfg-actions-content">';
    html += localLLMActionButton('probe', 'config.local_llm.probe', false);
    html += localLLMActionButton('install', 'config.local_llm.install', !status.release_manifest_ready);
    html += localLLMActionButton('start', 'config.local_llm.start', false);
    html += localLLMActionButton('stop', 'config.local_llm.stop', false);
    html += localLLMActionButton('recreate', 'config.local_llm.recreate', false);
    html += localLLMActionButton('smoke_test', 'config.local_llm.smoke_test', false);
    html += localLLMActionButton('benchmark', 'config.local_llm.benchmark', false);
    html += cfgActionResult.html('local-llm-action-result');
    html += '</div></div>';
    if (status.release_manifest_ready === false) {
        html += '<div class="cfg-note-banner cfg-note-banner-warning">' + t('config.local_llm.release_gate') + '</div>';
    }

    html += '<div class="cfg-group-title cfg-group-title-top">' + t('config.local_llm.routing') + '</div>';
    html += localLLMPlainSelect('local-llm-role', displayedRole, 'config.local_llm.role', [
        ['test_only', t('config.local_llm.role_test')], ['fallback', t('config.local_llm.role_fallback')],
        ['primary', t('config.local_llm.role_primary')]
    ], 'localLLMRenderRoutingPreview()');
    html += localLLMPlainSelect('local-llm-regular-provider', selectedRegular, 'config.local_llm.regular_provider',
        providers.map(provider => [provider.id, provider.name || provider.id]), 'localLLMRenderRoutingPreview()',
        localLLMPreservedProviderOption(selectedRegular, providers));
    html += '<div id="local-llm-routing-preview" class="cfg-note-banner"></div>';
    html += '<button type="button" class="btn-save" data-local-llm-saved-action data-local-llm-apply data-policy-disabled="false" onclick="localLLMApplyRole()">' + t('config.local_llm.apply_role') + '</button>';
    html += cfgActionResult.html('local-llm-role-result');
    html += '</div>';

    document.getElementById('content').innerHTML = html;
    attachChangeListeners();
    document.querySelector('[data-path="local_llm.model_family"]').addEventListener('change', event => localLLMChangeFamily(event.target.value));
    localLLMRenderRoutingPreview();
    localLLMUpdateSavedActionState();
    localLLMRefreshStatus();
}

function localLLMChangeFamily(family) {
    if (family !== 'qwen' && family !== 'ling' && family !== 'spark') return;
    localLLMSetDraftValue('local_llm.model_family', family);
    localLLMSetDraftValue('local_llm.model_variant', family === 'ling' ? 'q4_k_l' : 'q4_k_m');
    localLLMSetDraftValue('local_llm.mtp', 'off');
    localLLMSetDraftValue('local_llm.context_size', family === 'spark' ? 65536 : 16384);
    renderLocalLLMSection(null);
}

// Help text of a control: <label key>_help, rendered under the control when it exists.
function localLLMHelp(labelKey) {
    const help = tOr(labelKey + '_help', '');
    return help ? '<div class="field-help">' + escapeHtml(help) + '</div>' : '';
}

function localLLMEnabledToggle(checked, labelKey) {
    return '<div class="field-group"><div class="field-label">' + t(labelKey) + '</div><div class="toggle-wrap">' +
        '<div class="toggle' + (checked ? ' on' : '') + '" data-path="local_llm.enabled" ' +
        'onclick="localLLMToggleEnabled(this)"></div>' +
        '<span class="toggle-label">' + (checked ? t('config.toggle.active') : t('config.toggle.inactive')) + '</span></div>' +
        localLLMHelp(labelKey) + '</div>';
}

function localLLMSetDraftValue(path, value) {
    setNestedValue(configData, path, value);
    if (window.AuraConfigState && typeof window.AuraConfigState.set === 'function') {
        window.AuraConfigState.set(path, value);
    }
}

function localLLMCurrentDraft() {
    if (window.AuraConfigState && typeof window.AuraConfigState.snapshot === 'function') {
        const snapshot = window.AuraConfigState.snapshot();
        if (snapshot && snapshot.draft) return snapshot.draft;
    }
    return configData;
}

function localLLMDisableRoutingPlan(config, providers) {
    const localProvider = 'aurago-qwen-local';
    const mainProvider = String(config && config.llm && config.llm.provider || '').trim();
    const fallback = config && config.fallback_llm || {};
    const fallbackProvider = String(fallback.provider || '').trim();
    const localIsPrimary = mainProvider === localProvider;
    const localIsFallback = fallback.enabled === true && fallbackProvider === localProvider;
    if (!localIsPrimary && !localIsFallback) {
        return { ok: true, regularProvider: '', changes: {} };
    }

    const regularProviders = configGeneralProviders(providers || []).filter(provider => provider && provider.id && provider.id !== localProvider);
    let regularProvider = localIsPrimary ? fallbackProvider : mainProvider;
    if (!regularProviders.some(provider => provider.id === regularProvider)) {
        regularProvider = regularProviders.length ? regularProviders[0].id : '';
    }
    if (!regularProvider) return { ok: false, regularProvider: '', changes: {} };

    return {
        ok: true,
        regularProvider,
        changes: {
            'llm.provider': regularProvider,
            'fallback_llm.enabled': false,
            'fallback_llm.provider': ''
        }
    };
}

function localLLMToggleEnabled(element) {
    toggleBool(element);
    const enabled = element.classList.contains('on');
    localLLMSetDraftValue('local_llm.enabled', enabled);
    if (enabled) return;

    const draft = localLLMCurrentDraft();
    const providers = configGeneralProviders((draft.providers || []).filter(provider => provider && provider.id));
    const plan = localLLMDisableRoutingPlan(draft, providers);
    if (!plan.ok) {
        element.classList.add('on');
        if (element.nextElementSibling) element.nextElementSibling.textContent = t('config.toggle.active');
        if (typeof syncToggleA11y === 'function') syncToggleA11y(element);
        localLLMSetDraftValue('local_llm.enabled', true);
        const target = document.getElementById('local-llm-status');
        if (target) cfgStatusBanner(target, 'degraded', { detail: t('config.local_llm.error_prefix') + ': ' + t('config.local_llm.regular_provider') });
        return;
    }

    Object.entries(plan.changes).forEach(([path, value]) => localLLMSetDraftValue(path, value));
    const role = document.getElementById('local-llm-role');
    const provider = document.getElementById('local-llm-regular-provider');
    if (role) role.value = 'test_only';
    if (provider && plan.regularProvider) provider.value = plan.regularProvider;
    localLLMRenderRoutingPreview();
}

function localLLMToggle(path, checked, labelKey) {
    return '<div class="field-group"><div class="field-label">' + t(labelKey) + '</div><div class="toggle-wrap">' +
        '<div class="toggle' + (checked ? ' on' : '') + '" data-path="' + escapeAttr(path) +
        '" onclick="toggleBool(this);setNestedValue(configData,\'' + path + '\',this.classList.contains(\'on\'))"></div>' +
        '<span class="toggle-label">' + (checked ? t('config.toggle.active') : t('config.toggle.inactive')) + '</span></div>' +
        localLLMHelp(labelKey) + '</div>';
}

function localLLMSelect(path, value, labelKey, options, dataType) {
    return '<div class="field-group"><div class="field-label">' + t(labelKey) + '</div><select class="field-select" data-path="' +
        escapeAttr(path) + '" aria-label="' + escapeAttr(t(labelKey)) + '"' + (dataType ? ' data-type="' + escapeAttr(dataType) + '"' : '') + '>' +
        options.map(option => '<option value="' + escapeAttr(option[0]) + '"' +
        (String(value) === String(option[0]) ? ' selected' : '') + (option[2] ? ' disabled' : '') + '>' +
        escapeHtml(option[1]) + '</option>').join('') +
        '</select>' + localLLMHelp(labelKey) + '</div>';
}

function localLLMPlainSelect(id, value, labelKey, options, onChange, preservedOptionHTML = '') {
    return '<div class="field-group"><div class="field-label">' + t(labelKey) + '</div><select class="field-select" id="' +
        escapeAttr(id) + '" onchange="' + onChange + '" aria-label="' + escapeAttr(t(labelKey)) + '">' + preservedOptionHTML + options.map(option => '<option value="' + escapeAttr(option[0]) + '"' +
        (String(value) === String(option[0]) ? ' selected' : '') + '>' + escapeHtml(option[1]) + '</option>').join('') +
        '</select>' + localLLMHelp(labelKey) + '</div>';
}

function localLLMNumber(path, value, labelKey, min, max) {
    return '<div class="field-group"><div class="field-label">' + t(labelKey) + '</div><input class="field-input" type="number" min="' +
        min + '" max="' + max + '" data-path="' + escapeAttr(path) + '" value="' + escapeAttr(value) + '" aria-label="' + escapeAttr(t(labelKey)) + '">' +
        localLLMHelp(labelKey) + '</div>';
}

function localLLMActionButton(action, labelKey, disabled) {
    const primary = action === 'install' || action === 'smoke_test';
    return '<button type="button" class="' + (primary ? 'btn-save' : 'btn-secondary') +
        '" data-local-llm-saved-action data-policy-disabled="' + (disabled ? 'true' : 'false') +
        '" data-local-llm-action="' + action + '" onclick="localLLMAction(\'' + action + '\')"' + (disabled ? ' disabled' : '') + '>' + t(labelKey) + '</button>';
}

function localLLMUpdateSavedActionState() {
    document.querySelectorAll('[data-local-llm-saved-action]').forEach(button => {
        button.disabled = isDirty || button.dataset.policyDisabled === 'true' || _localLLMInstallPending || _localLLMActionBusy ||
            Boolean(_localLLMStatus && _localLLMStatus.operation_in_progress);
    });
}

// Banner state for the runtime state reported by /api/local-llm/status.
function localLLMBannerState(status) {
    const state = status && status.state;
    if (!state) return 'unknown';
    if (state === 'running') return 'connected';
    if (state === 'error') return 'error';
    if (state === 'ready_to_install') return 'unconfigured';
    if (['downloading', 'pulling', 'starting', 'testing', 'benchmarking'].includes(state)) return 'checking';
    if (state === 'disabled' || state === 'stopped') return 'off';
    return 'unknown';
}

function localLLMStatusText(status) {
    if (!status || !status.state) return t('config.local_llm.status_unknown');
    const state = localLLMLocalizedRuntimeValue('state', status.state);
    const compatibility = localLLMLocalizedRuntimeValue('compat', status.compatibility || 'unknown');
    let text = t('config.local_llm.status_summary')
        .replace('{state}', state)
        .replace('{compatibility}', compatibility)
        .replace('{backend}', status.backend || '—');
    if (status.model_name) text = status.model_name + ' · ' + text;
    if (status.error_code) text += ' · ' + t('config.local_llm.error_prefix') + ': ' + status.error_code;
    if (status.resolved_profile) text += ' · ' + t('config.local_llm.resolved_profile') + ': ' + status.resolved_profile;
    if (status.active_requests) text += ' · ' + t('config.local_llm.active_requests') + ': ' + status.active_requests;
    if (status.operation_in_progress && Number.isFinite(Number(status.progress))) {
        text += ' · ' + (Math.max(0, Math.min(1, Number(status.progress))) * 100).toFixed(1) + ' %';
    }
    return text;
}

function localLLMPromptCacheStatus(status) {
    const cache = status && status.prompt_cache ? status.prompt_cache : {};
    const state = localLLMLocalizedRuntimeValue('cache_state', cache.state || 'disabled');
    const profile = status && status.performance_profile ? status.performance_profile : '—';
    const hitRate = Math.max(0, Math.min(1, Number(cache.hit_rate) || 0));
    let text = '<strong>' + escapeHtml(t('config.local_llm.prompt_cache')) + '</strong><br>' +
        escapeHtml(t('config.local_llm.performance_profile')) + ': ' + escapeHtml(profile) + ' · ' +
        escapeHtml(t('config.local_llm.cache_state')) + ': ' + escapeHtml(state) + ' · ' +
        escapeHtml(t('config.local_llm.cache_hit_rate')) + ': ' + escapeHtml((hitRate * 100).toFixed(1) + ' %');
    text += '<br>' +
        escapeHtml(t('config.local_llm.cache_qualification')) + ': ' +
        escapeHtml(t(cache.qualified ? 'common.yes' : 'common.no')) + ' · ' +
        escapeHtml(t('config.local_llm.cache_decision_persistence')) + ': ' +
        escapeHtml(t(cache.decision_persisted ? 'common.yes' : 'common.no'));
    if (Number(cache.cache_ram_mib) > 0) {
        text += ' · ' + escapeHtml(t('config.local_llm.cache_ram', { size: String(cache.cache_ram_mib) }));
    }
    if (Number(cache.cold_ttft_ms) > 0 || Number(cache.warm_ttft_ms) > 0) {
        text += '<br>' + escapeHtml(t('config.local_llm.cache_ttft')
            .replace('{cold}', localLLMFormatMilliseconds(cache.cold_ttft_ms))
            .replace('{warm}', localLLMFormatMilliseconds(cache.warm_ttft_ms)));
    }
    text += '<br><span class="field-help">' + escapeHtml(t('config.local_llm.prompt_cache_first_start')) + '</span>';
    if (cache.error_code) {
        text += '<br>' + escapeHtml(t('config.local_llm.error_prefix') + ': ' + localLLMCacheErrorText(cache.error_code));
    }
    return '<div id="local-llm-prompt-cache" class="cfg-note-banner">' + text + '</div>';
}

function localLLMCacheErrorText(errorCode) {
    const code = String(errorCode || '');
    let key = 'config.local_llm.cache_error_runtime';
    if (code === 'prompt_cache_probe_tool_unavailable') key = 'config.local_llm.cache_error_probe_tool';
    else if (code === 'prompt_cache_semantic_mismatch') key = 'config.local_llm.cache_error_semantic';
    else if (code === 'prompt_cache_reuse_below_80_percent') key = 'config.local_llm.cache_error_reuse';
    else if (code === 'prompt_cache_measurements_unavailable') key = 'config.local_llm.cache_error_ttft';
    else if (code === 'prompt_cache_qualification_timeout') key = 'config.local_llm.cache_error_timeout';
    else if (code === 'prompt_cache_decision_write_failed') key = 'config.local_llm.cache_error_persistence';
    return tOr(key, code);
}

function localLLMFormatMilliseconds(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) return '—';
    return numeric >= 1000 ? t('config.local_llm.unit_seconds', { value: (numeric / 1000).toFixed(2) }) : t('config.local_llm.unit_milliseconds', { value: numeric.toFixed(0) });
}

function localLLMLocalizedRuntimeValue(kind, value) {
    const normalized = String(value || 'unknown').toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const key = 'config.local_llm.' + kind + '_' + normalized;
    return tOr(key, String(value || 'unknown'));
}

function localLLMSavedOnly() {
    if (!isDirty) return true;
    cfgActionResult.show('local-llm-action-result', 'warning', t('config.local_llm.save_first'));
    return false;
}

async function localLLMRefreshStatus() {
    try {
        const response = await fetch('/api/local-llm/status');
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || ('HTTP ' + response.status));
        const previous = _localLLMStatus;
        const changed = !previous || JSON.stringify(previous) !== JSON.stringify(data);
        const structureChanged = !previous || previous.acknowledgement_required !== data.acknowledgement_required ||
            previous.release_manifest_ready !== data.release_manifest_ready || previous.role !== data.role;
        _localLLMStatus = data;
        if (_localLLMInstallPending &&
            (data.state === 'running' && Number(data.progress) >= 1 || data.state === 'error')) {
            _localLLMInstallPending = false;
        }
        if (changed && document.getElementById('local-llm-status')) {
            if (structureChanged) {
                renderLocalLLMSection(null);
                return;
            }
            localLLMUpdateStatusDOM();
        }
        localLLMSchedulePolling();
    } catch (error) {
        const target = document.getElementById('local-llm-status');
        if (target) cfgStatusBanner(target, 'error', { detail: t('config.local_llm.error_prefix') + ': ' + error.message, retry: localLLMRefreshStatus });
    }
}

function localLLMUpdateStatusDOM() {
    const status = _localLLMStatus || {};
    const target = document.getElementById('local-llm-status');
    if (target) cfgStatusBanner(target, localLLMBannerState(status), { detail: localLLMStatusText(status) });
    const cache = document.getElementById('local-llm-prompt-cache');
    if (cache) cache.outerHTML = localLLMPromptCacheStatus(status);
    localLLMUpdateSavedActionState();
}

function localLLMSchedulePolling() {
    if (_localLLMPollTimer) {
        clearTimeout(_localLLMPollTimer);
        _localLLMPollTimer = null;
    }
    if (!document.getElementById('local-llm-status') || !_localLLMStatus) return;
    const activeStates = ['downloading', 'pulling', 'starting', 'testing', 'benchmarking'];
    if (_localLLMInstallPending || _localLLMStatus.operation_in_progress || activeStates.includes(_localLLMStatus.state)) {
        _localLLMPollTimer = setTimeout(localLLMRefreshStatus, 2000);
    }
}

let _localLLMActionBusy = false;

async function localLLMAction(action) {
    if (_localLLMActionBusy || !localLLMSavedOnly()) return;
    if (action === 'recreate' && !(await showConfirm(t('config.local_llm.confirm_recreate_title'), t('config.local_llm.confirm_recreate_message')))) return;
    _localLLMActionBusy = true;
    const busyButton = document.querySelector('[data-local-llm-action="' + action + '"]');
    localLLMUpdateSavedActionState();
    const path = action === 'probe' ? '/api/local-llm/probe' : (action === 'install' ? '/api/local-llm/install' : '/api/local-llm/action');
    const body = action === 'probe' || action === 'install' ? {} : { action };
    const target = document.getElementById('local-llm-status');
    if (target) cfgStatusBanner(target, 'checking', { detail: t('config.local_llm.working') });
    if (action === 'install') {
        _localLLMInstallPending = true;
        localLLMUpdateSavedActionState();
    }
    if (_localLLMPollTimer) clearTimeout(_localLLMPollTimer);
    _localLLMPollTimer = setTimeout(localLLMRefreshStatus, 500);
    try {
        const outcome = await cfgActionResult(busyButton, async () => {
            const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || data.error || ('HTTP ' + response.status));
            return data;
        }, {
            target: 'local-llm-action-result',
            pending: t('config.local_llm.working'),
            success: o => action === 'smoke_test' ? t('config.local_llm.smoke_test') + ': ' + t('config.local_llm.result_ok')
                : action === 'benchmark' ? t('config.local_llm.benchmark') + ': ' + localLLMFormatResult(o.body) : '',
            failure: t('config.local_llm.error_prefix') + ':',
            onError: o => {
                if (action === 'install') _localLLMInstallPending = false;
                if (_localLLMPollTimer) {
                    clearTimeout(_localLLMPollTimer);
                    _localLLMPollTimer = null;
                }
                const banner = document.getElementById('local-llm-status');
                if (banner) cfgStatusBanner(banner, 'error', { detail: t('config.local_llm.error_prefix') + ': ' + o.reason, retry: localLLMRefreshStatus });
            }
        });
        if (outcome.ok) await localLLMRefreshStatus();
    } finally {
        _localLLMActionBusy = false;
        localLLMUpdateSavedActionState();
    }
}

function localLLMFormatResult(data) {
    if (!data || typeof data !== 'object') return String(data == null ? '' : data);
    const parts = Object.keys(data).filter(k => data[k] !== null && typeof data[k] !== 'object')
        .map(k => k + ' ' + data[k]);
    return parts.length ? parts.join(', ') : JSON.stringify(data);
}

async function localLLMAcknowledge() {
    if (_localLLMActionBusy || !localLLMSavedOnly() || !_localLLMStatus) return;
    _localLLMActionBusy = true;
    localLLMUpdateSavedActionState();
    try {
        const outcome = await cfgActionResult(document.querySelector('[data-local-llm-ack]'), async () => {
            const response = await fetch('/api/local-llm/acknowledgement', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fingerprint: _localLLMStatus.hardware_fingerprint })
            });
            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                throw new Error(data.message || data.error || ('HTTP ' + response.status));
            }
            return { status: 'ok' };
        }, { target: 'local-llm-action-result', failure: t('config.local_llm.error_prefix') + ':' });
        if (outcome.ok) await localLLMRefreshStatus();
    } finally {
        _localLLMActionBusy = false;
        localLLMUpdateSavedActionState();
    }
}

function localLLMRegularProvider(role, providers) {
    const main = configData.llm && configData.llm.provider;
    const fallback = configData.fallback_llm && configData.fallback_llm.provider;
    const candidate = role === 'primary' ? fallback : main;
    if (providers.some(provider => provider.id === candidate)) return candidate;
    if (candidate && (configData.providers || []).some(provider => provider && provider.id === candidate)) return candidate;
    return providers.length ? providers[0].id : '';
}

function localLLMPreservedProviderOption(providerID, eligibleProviders) {
    const option = configPreservedProviderOptionHTML(providerID, eligibleProviders);
    return option.replace('<option ', '<option disabled ');
}

function localLLMRenderRoutingPreview() {
    const role = document.getElementById('local-llm-role');
    const provider = document.getElementById('local-llm-regular-provider');
    const target = document.getElementById('local-llm-routing-preview');
    if (!role || !provider || !target) return;
    target.textContent = t('config.local_llm.routing_preview')
        .replace('{role}', t('config.local_llm.role_' + (role.value === 'test_only' ? 'test' : role.value)))
        .replace('{provider}', provider.options[provider.selectedIndex] ? provider.options[provider.selectedIndex].text : '—');
    const currentFallback = configData.fallback_llm || {};
    const replacesFallback = currentFallback.enabled && currentFallback.provider &&
        currentFallback.provider !== 'aurago-qwen-local' &&
        (role.value === 'fallback' || role.value === 'primary' && currentFallback.provider !== provider.value);
    if (replacesFallback) {
        target.textContent += ' ' + t('config.local_llm.replaces_fallback');
        target.className = 'cfg-note-banner cfg-note-banner-warning';
    } else {
        target.className = 'cfg-note-banner';
    }
}

async function localLLMApplyRole() {
    if (!localLLMSavedOnly() || !_localLLMStatus) return;
    const role = document.getElementById('local-llm-role').value;
    const regularProvider = document.getElementById('local-llm-regular-provider').value;
    if (!configGeneralProviders(configData.providers || []).some(provider => provider.id === regularProvider)) {
        cfgActionResult.show('local-llm-role-result', 'warning', t('config.providers.not_available_here'));
        return;
    }
    await cfgActionResult(document.querySelector('[data-local-llm-apply]'), async () => {
        const response = await fetch('/api/local-llm/role', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role, regular_provider: regularProvider, config_revision: _localLLMStatus.config_revision })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || data.error || ('HTTP ' + response.status));
        window.location.reload();
        return data;
    }, { target: 'local-llm-role-result', failure: t('config.local_llm.error_prefix') + ':' });
}

document.addEventListener('aurago:config-saved', () => {
    localLLMUpdateSavedActionState();
    localLLMRefreshStatus();
});

document.addEventListener('input', () => window.setTimeout(localLLMUpdateSavedActionState, 0));
document.addEventListener('change', () => window.setTimeout(localLLMUpdateSavedActionState, 0));

window.addEventListener('cfg:section-leave', () => {
    if (_localLLMPollTimer) {
        clearTimeout(_localLLMPollTimer);
        _localLLMPollTimer = null;
    }
});

window.addEventListener('beforeunload', () => {
    if (_localLLMPollTimer) clearTimeout(_localLLMPollTimer);
});
