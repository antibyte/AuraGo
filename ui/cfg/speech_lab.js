// cfg/speech_lab.js — optional local ASR/TTS orchestrator

let speechLabSection = null;
let speechLabStatus = null;
let speechLabCatalog = null;
let speechLabCapability = null;
let speechLabSuggestions = null;
let speechLabShowExperimental = false;
let speechLabProviders = [];
let speechLabProviderLoadFailed = false;
let speechLabPendingAction = null;
let speechLabSavingProfile = false;

function speechLabEnsureData() {
    if (!configData.speech_lab) configData.speech_lab = {};
    const data = configData.speech_lab;
    if (!data.base_url) data.base_url = 'http://s2s-vulkan:8765';
    if (!data.deployment) data.deployment = {};
    if (!data.deployment.mode) data.deployment.mode = 'managed';
    if (!data.deployment.bundle) data.deployment.bundle = 'stable';
    if (!data.deployment.gpu_backend) data.deployment.gpu_backend = 'auto';
    if (!data.language) data.language = 'de';
    delete data.voice;
    data.chat_llm_provider_id = String(data.chat_llm_provider_id || '').trim();
    if (!data.timeout_seconds) data.timeout_seconds = 60;
    return data;
}

async function renderSpeechLabSection(section) {
    if (section) speechLabSection = section;
    speechLabSection = speechLabSection || section;
    const data = speechLabEnsureData();
    await speechLabLoadProviders();
    let html = '<div class="cfg-section active speech-lab-section" id="speech_lab">';
    html += '<div class="section-header">' + escapeHtml(speechLabSection.label) + '</div>';
    html += '<div class="section-desc">' + escapeHtml(speechLabSection.desc) + '</div>';
    html += '<div class="cfg-note-banner cfg-note-banner-info">' + escapeHtml(t('config.speech_lab.ownership_note')) + '</div>';
    html += speechLabToggle('speech_lab.enabled', data.enabled === true, 'config.speech_lab.enabled', 'config.speech_lab.enabled_help');
    html += speechLabToggle('speech_lab.sip_enabled', data.sip_enabled === true, 'config.speech_lab.sip_enabled', 'config.speech_lab.sip_enabled_help');
    html += speechLabToggle('speech_lab.chat_input_enabled', data.chat_input_enabled === true, 'config.speech_lab.chat_input_enabled', 'config.speech_lab.chat_input_enabled_help');
    html += speechLabToggle('speech_lab.chat_output_enabled', data.chat_output_enabled === true, 'config.speech_lab.chat_output_enabled', 'config.speech_lab.chat_output_enabled_help');
    html += '<div class="cfg-group-title cfg-group-title-top">' + escapeHtml(t('config.speech_lab.connection')) + '</div>';
    if (data.deployment.mode !== 'managed') {
        html += speechLabField('speech_lab.base_url', data.base_url, 'url', 'config.speech_lab.base_url', 'config.speech_lab.base_url_help');
        html += speechLabField('speech_lab.browser_backend_url', data.browser_backend_url || '', 'url', 'config.speech_lab.browser_backend_url', 'config.speech_lab.browser_backend_url_help');
    } else {
        html += '<div class="cfg-note-banner cfg-note-banner-info">' + escapeHtml(t('config.speech_lab.env_managed')) + '</div>';
    }
    html += speechLabField('speech_lab.language', data.language, 'text', 'config.speech_lab.language', 'config.speech_lab.language_help');
    html += speechLabProviderField(data.chat_llm_provider_id);
    if (speechLabProviderLoadFailed) {
        html += '<div class="cfg-note-banner cfg-note-banner-warning">' + escapeHtml(t('config.speech_lab.provider_load_failed')) + '</div>';
    }
    html += speechLabField('speech_lab.timeout_seconds', data.timeout_seconds, 'number', 'config.speech_lab.timeout', 'config.speech_lab.timeout_help', ' min="1" max="60"');
    html += '<div class="cfg-group-title cfg-group-title-top">' + escapeHtml(t('config.speech_lab.runtime')) + '</div>';
    html += '<div id="speech-lab-status" class="cfg-note-banner">' + escapeHtml(t('config.speech_lab.checking')) + '</div>';
    html += '<div class="cfg-actions-row speech-lab-actions"><button id="speech-lab-refresh" type="button" class="btn-secondary" onclick="speechLabRefresh()">' + escapeHtml(t('config.speech_lab.refresh')) + '</button>';
    const browserURL = speechLabBrowserURL(data.advanced_ui_url);
    if (browserURL) {
        html += '<a id="speech-lab-advanced-link" class="btn-secondary btn-speech-lab" href="' + escapeAttr(browserURL) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(t('config.speech_lab.open_advanced')) + '</a>';
    } else {
        html += '<button id="speech-lab-advanced-link" type="button" class="btn-secondary btn-speech-lab" disabled>' + escapeHtml(t('config.speech_lab.open_advanced')) + '</button>';
    }
    html += '</div>';
    html += '<div id="speech-lab-action-status" class="cfg-note-banner" role="status" aria-live="polite" hidden></div>';
    html += '<div id="speech-lab-deployment"></div><div id="speech-lab-capability"></div><div id="speech-lab-suggestions"></div><div id="speech-lab-stack"></div>';
    html += '</div>';
    document.getElementById('content').innerHTML = html;
    attachChangeListeners();
    await speechLabRefresh(false);
}

function speechLabBrowserURL(configured) {
    return configData?.auth?.enabled === false ? '' : '/speech-lab/';
}

function speechLabWarningText(code) {
    if (code === 'advanced_ui_url_missing') return '';
    if (code === 'browser_backend_url_missing') return t('config.speech_lab.browser_backend_url_missing');
    if (code === 'auth_required') return t('config.speech_lab.auth_required');
    return String(code || '');
}

function speechLabToggle(path, enabled, labelKey, helpKey) {
    return '<div class="field-group"><div class="field-label">' + escapeHtml(t(labelKey)) + '</div>' +
        '<div class="field-help">' + escapeHtml(t(helpKey)) + '</div><div class="toggle-wrap">' +
        '<div class="toggle' + (enabled ? ' on' : '') + '" data-path="' + escapeAttr(path) + '" onclick="toggleBool(this)"></div>' +
        '<span class="toggle-label">' + escapeHtml(enabled ? t('config.toggle.active') : t('config.toggle.inactive')) + '</span></div></div>';
}

function speechLabField(path, value, type, labelKey, helpKey, extra) {
    return '<label class="field-group"><span class="field-label">' + escapeHtml(t(labelKey)) + '</span>' +
        '<span class="field-help">' + escapeHtml(t(helpKey)) + '</span><input class="field-input" type="' + type + '" data-path="' +
        escapeAttr(path) + '" value="' + escapeAttr(value) + '"' + (extra || '') + '></label>';
}

function speechLabHardwareBackend(value) {
    const normalized = String(value || '').trim().toLowerCase();
    return ['auto', 'cuda', 'vulkan', 'cpu'].includes(normalized) ? normalized : 'auto';
}

function speechLabHardwareLabel(value) {
    switch (speechLabHardwareBackend(value)) {
    case 'cuda': return t('config.speech_lab.hardware_cuda');
    case 'vulkan': return t('config.speech_lab.hardware_vulkan');
    case 'cpu': return t('config.speech_lab.hardware_cpu');
    default: return t('config.speech_lab.hardware_auto');
    }
}

function speechLabHardwareProfileField(selected, disabled) {
    const value = speechLabHardwareBackend(selected);
    const options = [
        ['auto', t('config.speech_lab.hardware_auto')],
        ['cuda', t('config.speech_lab.hardware_cuda')],
        ['vulkan', t('config.speech_lab.hardware_vulkan')],
        ['cpu', t('config.speech_lab.hardware_cpu')]
    ].map(([option, label]) => '<option value="' + option + '"' + (option === value ? ' selected' : '') + '>' + escapeHtml(label) + '</option>').join('');
    return '<label class="field-group speech-lab-hardware-profile"><span class="field-label">' + escapeHtml(t('config.speech_lab.hardware_profile')) + '</span>' +
        '<span class="field-help">' + escapeHtml(t('config.speech_lab.hardware_profile_help')) + '</span>' +
        '<select class="field-select" data-path="speech_lab.deployment.gpu_backend"' + (disabled ? ' disabled' : '') + '>' + options + '</select></label>';
}

function speechLabProviderField(selected) {
    let options = '<option value="">' + escapeHtml(t('config.speech_lab.global_provider')) + '</option>';
    let selectedFound = !selected;
    const eligibleProviders = speechLabProviders.filter(provider => provider.usage !== 'decisions' && provider.runtime_chat?.eligible === true);
    eligibleProviders.forEach(provider => {
        const id = String(provider.id || '').trim();
        if (!id) return;
        if (id === selected) selectedFound = true;
        let label = [provider.name || id, provider.model || ''].filter(Boolean).join(' · ');
        if (provider.runtime_chat?.configured !== true) label += ' — ' + t('config.speech_lab.provider_not_configured');
        options += '<option value="' + escapeAttr(id) + '"' + (id === selected ? ' selected' : '') + '>' + escapeHtml(label) + '</option>';
    });
    if (!selectedFound && speechLabProviders.some(provider => String(provider.id || '').trim() === selected && provider.usage === 'decisions')) {
        options += configPreservedProviderOptionHTML(selected, eligibleProviders);
        selectedFound = true;
    }
    if (!selectedFound) {
        const selectedProvider = speechLabProviders.find(provider => String(provider.id || '').trim() === selected);
        const label = selectedProvider ? [selectedProvider.name || selected, selectedProvider.model || ''].filter(Boolean).join(' · ') : selected;
        options += '<option value="' + escapeAttr(selected) + '" selected disabled>' + escapeHtml(label + ' — ' + t('config.speech_lab.provider_unavailable')) + '</option>';
    }
    return '<label class="field-group"><span class="field-label">' + escapeHtml(t('config.speech_lab.chat_llm_provider')) + '</span>' +
        '<span class="field-help">' + escapeHtml(t('config.speech_lab.chat_llm_provider_help')) + '</span>' +
        '<select class="field-select" data-path="speech_lab.chat_llm_provider_id">' + options + '</select></label>';
}

async function speechLabLoadProviders() {
    speechLabProviderLoadFailed = false;
    try {
        const response = await fetch('/api/providers');
        const providers = await speechLabJSON(response);
        speechLabProviders = Array.isArray(providers) ? providers : [];
    } catch (_) {
        speechLabProviders = [];
        speechLabProviderLoadFailed = true;
    }
}

function speechLabFeedback(message, kind = 'info', busy = false) {
    const node = document.getElementById('speech-lab-action-status');
    if (!node) return;
    if (node.dataset.message === message && node.dataset.kind === kind && node.dataset.busy === String(busy)) return;
    node.hidden = false;
    node.className = 'cfg-note-banner cfg-note-banner-' + kind;
    node.dataset.message = message;
    node.dataset.kind = kind;
    node.dataset.busy = String(busy);
    const label = document.createElement('span');
    label.textContent = message;
    node.replaceChildren(label);
    if (busy) {
        const bar = document.createElement('progress');
        bar.max = 100;
        bar.setAttribute('aria-label', message);
        node.appendChild(bar);
    }
}

function speechLabActionLabel(action) {
    return t(action === 'stack' ? 'config.speech_lab.apply_stack' : 'config.speech_lab.deployment_' + action);
}

function speechLabBeginStatusCheck() {
    const status = document.getElementById('speech-lab-status');
    if (!status) return;
    status.className = 'cfg-note-banner';
    status.textContent = t('config.speech_lab.checking');
    document.getElementById('speech-lab-active')?.remove();
    document.getElementById('speech-lab-deployment-state')?.remove();
    document.querySelector('#speech-lab-deployment .speech-lab-hardware-status')?.remove();
}

function speechLabActiveCombination() {
    const status = speechLabStatus;
    if (!status?.enabled || !status.ready || !status.asr_id || !status.tts_id || speechLabPendingAction) return '';
    return [status.asr_id, status.tts_id, status.voice].filter(Boolean).join(' + ');
}

function speechLabRunningFeedback(operation, deployment) {
    if (!deployment) speechLabBeginStatusCheck();
    const state = String(deployment?.state || '');
    const phase = ['pulling', 'starting', 'stopping', 'removing', 'checking'].includes(state)
        ? t('config.speech_lab.phase_' + state) : '';
    const message = t('config.speech_lab.action_running').replace('{action}', speechLabActionLabel(operation.action)) +
        (phase ? ' · ' + phase : '');
    speechLabFeedback(message, 'info', true);
}

function speechLabLockActions(includeRefresh = true) {
    const selector = '#speech-lab-deployment button, #speech-lab-stack button, #speech-lab-stack select, #speech-lab-stack input, #speech-lab-suggestions button, #speech-lab-deployment select' +
        (includeRefresh ? ', #speech-lab-refresh' : '');
    document.querySelectorAll(selector)
        .forEach(control => { control.disabled = true; });
}

function speechLabDeploymentBusy(deployment) {
    return !!speechLabPendingAction || speechLabSavingProfile ||
        ['pulling', 'starting', 'stopping', 'removing', 'checking'].includes(String(deployment.state || '')) ||
        deployment.recovery_pending === true || deployment.cleanup_pending === true;
}

function speechLabRestoreActions() {
    const busy = !speechLabStatus || speechLabDeploymentBusy(speechLabStatus.deployment || {});
    document.querySelectorAll('#speech-lab-deployment button, #speech-lab-deployment select')
        .forEach(control => { control.disabled = busy; });
    document.querySelectorAll('#speech-lab-asr, #speech-lab-tts, #speech-lab-experimental').forEach(control => { control.disabled = busy; });
    const voice = document.getElementById('speech-lab-voice');
    const backend = (speechLabCatalog?.backends || []).find(item => item.id === document.getElementById('speech-lab-tts')?.value) || {};
    const choices = speechLabVoiceChoices(backend);
    if (voice) voice.disabled = busy || choices.mode === 'fixed' || choices.voices.length === 0;
    speechLabUpdateStackAction();
    speechLabRenderSuggestions();
    const refreshButton = document.getElementById('speech-lab-refresh');
    if (refreshButton) refreshButton.disabled = document.getElementById('speech-lab-status')?.dataset.loading === 'true';
}

async function speechLabRefresh(announce = true) {
    const statusNode = document.getElementById('speech-lab-status');
    const refreshButton = document.getElementById('speech-lab-refresh');
    if (!statusNode || statusNode.dataset.loading === 'true' || (announce && (speechLabPendingAction || speechLabSavingProfile))) return false;
    statusNode.dataset.loading = 'true';
    if (refreshButton) {
        refreshButton.disabled = true;
        refreshButton.setAttribute('aria-busy', 'true');
    }
    if (announce) speechLabFeedback(t('config.speech_lab.checking'), 'info', true);
    speechLabBeginStatusCheck();
    speechLabLockActions();
    let results;
    try {
        const urls = [
            '/api/speech-lab/status', '/api/speech-lab/capability', '/api/speech-lab/catalog',
            '/api/speech-lab/suggestions?language=' + encodeURIComponent(speechLabEnsureData().language || 'de')
        ];
        results = await Promise.allSettled(urls.map(url => fetch(url).then(speechLabJSON)));
    } finally {
        delete statusNode.dataset.loading;
        if (refreshButton && refreshButton.isConnected) {
            refreshButton.disabled = !!speechLabPendingAction || speechLabSavingProfile;
            refreshButton.setAttribute('aria-busy', 'false');
        }
    }
    if (!statusNode.isConnected || document.getElementById('speech-lab-status') !== statusNode) return false;
    speechLabStatus = results[0].status === 'fulfilled' ? results[0].value : null;
    speechLabCapability = results[1].status === 'fulfilled' ? results[1].value : null;
    speechLabCatalog = results[2].status === 'fulfilled' ? results[2].value : null;
    speechLabSuggestions = results[3].status === 'fulfilled' ? results[3].value : null;
    if (!speechLabStatus) {
        statusNode.className = 'cfg-note-banner cfg-note-banner-warning';
        statusNode.textContent = t('config.speech_lab.unreachable');
    } else if (!speechLabStatus.enabled) {
        statusNode.className = 'cfg-note-banner';
        statusNode.textContent = t('config.speech_lab.disabled');
    } else {
        const onDemand = (speechLabStatus.asr_on_demand || speechLabStatus.tts_on_demand) &&
            (speechLabStatus.asr_ok || speechLabStatus.asr_on_demand) &&
            (speechLabStatus.tts_ok || speechLabStatus.tts_on_demand);
        statusNode.className = 'cfg-note-banner ' + (speechLabStatus.ready ? 'cfg-note-banner-success' : onDemand ? '' : 'cfg-note-banner-warning');
        statusNode.textContent = t(speechLabStatus.ready ? 'config.speech_lab.ready' :
            onDemand ? 'config.speech_lab.on_demand' : 'config.speech_lab.not_ready') +
            (speechLabStatus.environment_managed ? ' · ' + t('config.speech_lab.env_managed') : '');
        const active = speechLabActiveCombination();
        if (active) statusNode.textContent += ' · ' + t('config.speech_lab.active_combination') + ': ' + active;
    }
	const warnings = speechLabStatus && Array.isArray(speechLabStatus.warnings)
		? speechLabStatus.warnings.map(speechLabWarningText).filter(Boolean)
		: [];
	if (warnings.length) {
		statusNode.classList.add('cfg-note-banner-warning');
		statusNode.textContent += ' · ' + warnings.join(' · ');
	}
    const baseInput = document.querySelector('[data-path="speech_lab.base_url"]');
    if (baseInput && speechLabStatus && speechLabStatus.environment_managed) baseInput.disabled = true;
    const browserLink = document.getElementById('speech-lab-advanced-link');
    if (browserLink && browserLink.tagName === 'A') {
        const configuredBrowserURL = speechLabStatus?.advanced_ui_url || speechLabEnsureData().advanced_ui_url;
        browserLink.href = speechLabBrowserURL(configuredBrowserURL);
    }
    speechLabRenderCapability();
    speechLabRenderSuggestions();
    speechLabRenderStack();
    speechLabRenderDeployment();
    if (speechLabPendingAction) speechLabLockActions();
    else if (!speechLabStatus) speechLabLockActions(false);
    if (announce && !speechLabPendingAction && !speechLabSavingProfile) {
        const key = !speechLabStatus ? 'unreachable' :
            results.some(result => result.status === 'rejected') ? 'refresh_partial' : 'refresh_done';
        speechLabFeedback(t('config.speech_lab.' + key), key === 'refresh_done' ? 'success' : 'warning');
    }
    return !!speechLabStatus;
}

async function speechLabJSON(response) {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const codes = {
            voice_not_active: 'error_voice',
            module_not_provisioned: 'error_module', model_not_installed: 'error_module', host_module_delivery_pending: 'error_module',
            speech_lab_invalid_voice: 'error_invalid_voice', speech_lab_voice_mode_unsupported: 'voice_mode_unsupported',
            speech_lab_invalid_stack: 'select_stack', speech_lab_stack_busy: 'error_busy',
            stack_activation_failed: 'error_conflict', speech_lab_conflict: 'error_conflict',
            speech_lab_unavailable: 'unreachable', speech_lab_not_ready: 'not_ready'
        };
        const key = Object.hasOwn(codes, data.error) ? codes[data.error] : 'apply_failed';
        const error = new Error(t('config.speech_lab.' + key));
        error.code = data.error;
        error.status = response.status;
        throw error;
    }
    return data;
}

function speechLabRenderCapability() {
    const node = document.getElementById('speech-lab-capability');
    if (!node) return;
    if (!speechLabCapability) return node.replaceChildren();
    const legacy = speechLabCapability.gpu || speechLabCapability.hardware || {};
    const value = key => speechLabCapability[key] ?? legacy[key];
    const tier = value('tier') || t('config.speech_lab.unknown');
    const identity = [value('vendor'), value('device_name') || value('name')]
        .map(item => String(item || '').trim())
        .filter(Boolean)
        .filter((item, index, items) => items.findIndex(candidate => candidate.toLowerCase() === item.toLowerCase()) === index)
        .join(' · ');
    const accelerators = Array.isArray(value('accelerators'))
        ? [...new Set(value('accelerators').map(item => String(item || '').trim()).filter(Boolean))]
        : [];
    const formatGB = item => {
        if (item === null || item === undefined || item === '') return '';
        const number = Number(item);
        if (!Number.isFinite(number)) return '';
        return (Math.abs(number) >= 10 ? number.toFixed(0) : number.toFixed(1)).replace(/\.0$/, '') + ' GB';
    };
    const memory = [];
    const vramTotal = formatGB(value('vram_total_gb'));
    const vramFree = formatGB(value('vram_free_gb'));
    const ramTotal = formatGB(value('ram_total_gb'));
    const ramAvailable = formatGB(value('ram_available_gb'));
    if (vramTotal || vramFree) memory.push('VRAM ' + (vramTotal || '—') + (vramFree ? ' · ' + t('config.speech_lab.memory_free').replace('{value}', vramFree) : ''));
    if (ramTotal || ramAvailable) memory.push('RAM ' + (ramTotal || '—') + (ramAvailable ? ' · ' + t('config.speech_lab.memory_free').replace('{value}', ramAvailable) : ''));
    let details = '';
    if (accelerators.length) {
        details += '<div><strong>' + escapeHtml(t('config.speech_lab.capability_accelerators')) + ':</strong> ' + escapeHtml(accelerators.join(' · ')) + '</div>';
    }
    if (typeof value('host_agent_online') === 'boolean') {
        details += '<div><strong>' + escapeHtml(t('config.speech_lab.capability_host_agent')) + ':</strong> ' + (value('host_agent_online') ? cfgIcon('check', { label: t('config.toggle.active') }) : '—') + '</div>';
    }
    if (memory.length) {
        details += '<div><strong>' + escapeHtml(t('config.speech_lab.capability_memory')) + ':</strong> ' + escapeHtml(memory.join(' · ')) + '</div>';
    }
    node.innerHTML = '<div class="cfg-card"><div class="cfg-card-title">' + escapeHtml(t('config.speech_lab.capability')) + '</div>' +
        '<p>' + escapeHtml(String(tier)) + (identity ? ' · ' + escapeHtml(identity) : '') + '</p>' +
        (details ? '<div class="field-help speech-lab-capability-details">' + details + '</div>' : '') + '</div>';
}

function speechLabRenderDeployment() {
	const node = document.getElementById('speech-lab-deployment');
	if (!node) return;
	if (!speechLabStatus) return node.replaceChildren();
	const data = speechLabEnsureData();
	const deployment = speechLabStatus.deployment || {};
	const cleanupAvailable = deployment.cleanup_available === true;
	const managed = deployment.managed === true;
	if (!managed && !cleanupAvailable) {
		let externalHTML = '<div class="cfg-card speech-lab-external-card"><div class="cfg-card-title">' + escapeHtml(t('config.speech_lab.external_hardware_title')) + '</div>';
		externalHTML += '<p class="field-help">' + escapeHtml(t('config.speech_lab.external_hardware_help')) + '</p>';
        externalHTML += '<p class="speech-lab-command"><code>S2S_GPU=auto</code> <span>/</span> <code>S2S_GPU=vulkan</code> <span>·</span> <code>GGML_BACKEND</code> ' + escapeHtml(t('config.speech_lab.external_hardware_unset')) + '</p>';
		externalHTML += '<p class="field-help">' + escapeHtml(t('config.speech_lab.external_hardware_linux')) + '</p></div>';
		node.innerHTML = externalHTML;
		return;
	}
	const state = String(deployment.state || 'disabled');
	const installedBundle = String(deployment.bundle || '');
	const requestedBundle = String(deployment.requested_bundle || '');
	let html = '<div class="cfg-card"><div class="cfg-card-title">' + escapeHtml(managed ? t('config.speech_lab.deployment_managed') : t('config.speech_lab.external_hardware_title')) + '</div>';
	html += '<p id="speech-lab-deployment-state">' + escapeHtml(state) + (installedBundle ? ' · ' + cfgIcon('check') + ' ' + escapeHtml(installedBundle) : '') + (deployment.digest ? ' · ' + escapeHtml(deployment.digest.slice(0, 20)) : '') + '</p>';
	if (managed && requestedBundle && requestedBundle !== installedBundle) {
		html += '<p class="field-help">' + cfgIcon('check') + ' ' + escapeHtml(installedBundle || '—') + ' ' + cfgIcon('arrow-right') + ' ' + escapeHtml(requestedBundle) + '</p>';
	}
	if (deployment.last_error) html += '<p class="cfg-note-banner cfg-note-banner-warning">' + escapeHtml(deployment.last_error) + '</p>';
	if (!managed) {
		html += '<p class="field-help">' + escapeHtml(t('config.speech_lab.external_hardware_help')) + '</p>';
        html += '<p class="speech-lab-command"><code>S2S_GPU=auto</code> <span>/</span> <code>S2S_GPU=vulkan</code> <span>·</span> <code>GGML_BACKEND</code> ' + escapeHtml(t('config.speech_lab.external_hardware_unset')) + '</p>';
		html += '<p class="field-help">' + escapeHtml(t('config.speech_lab.external_hardware_linux')) + '</p>';
		html += '<div class="cfg-actions-row speech-lab-actions"><button type="button" class="btn-secondary" ' + (speechLabPendingAction || speechLabSavingProfile ? 'disabled' : '') + ' onclick="speechLabDeploymentAction(\'remove\')">' + escapeHtml(t('config.speech_lab.deployment_remove')) + '</button></div></div>';
		node.innerHTML = html;
		return;
	}
	const busy = speechLabDeploymentBusy(deployment);
	const gpuPath = 'speech_lab.deployment.gpu_backend';
	const draftGPU = window.AuraConfigState?.dirtyPaths().includes(gpuPath) ? window.AuraConfigState.get(gpuPath) : '';
	const requestedGPU = speechLabHardwareBackend(deployment.requested_gpu_backend || data.deployment.gpu_backend);
	const activeRaw = ['stopped', 'disabled'].includes(state) ? '' : String(deployment.active_gpu_backend || '').trim();
	const activeGPU = activeRaw ? speechLabHardwareBackend(activeRaw) : '';
	html += speechLabHardwareProfileField(draftGPU || requestedGPU, busy);
	html += '<div class="speech-lab-hardware-status" role="status"></div>';
	html += '<div class="field-group"><button type="button" class="btn-save btn-speech-lab-apply" ' + (busy ? 'disabled' : '') + ' onclick="speechLabApplyHardwareProfile()">' + escapeHtml(t('config.speech_lab.hardware_apply')) + '</button></div>';
    html += '<div class="cfg-actions-row speech-lab-actions">';
    html += '<button type="button" class="btn-secondary" ' + (busy ? 'disabled' : '') + ' onclick="speechLabDeploymentAction(\'install\')">' + escapeHtml(t('config.speech_lab.deployment_install')) + '</button>';
    html += '<button type="button" class="btn-secondary" ' + (busy ? 'disabled' : '') + ' onclick="speechLabDeploymentAction(\'start\')">' + escapeHtml(t('config.speech_lab.deployment_start')) + '</button>';
    html += '<button type="button" class="btn-secondary" ' + (busy ? 'disabled' : '') + ' onclick="speechLabDeploymentAction(\'update\')">' + escapeHtml(t('config.speech_lab.deployment_update')) + '</button>';
    html += '<button type="button" class="btn-secondary" ' + (busy ? 'disabled' : '') + ' onclick="speechLabDeploymentAction(\'stop\')">' + escapeHtml(t('config.speech_lab.deployment_stop')) + '</button>';
    html += '<button type="button" class="btn-secondary" ' + (busy ? 'disabled' : '') + ' onclick="speechLabDeploymentAction(\'remove\')">' + escapeHtml(t('config.speech_lab.deployment_remove')) + '</button>';
    html += '</div></div>';
    node.innerHTML = html;

    const profile = node.querySelector('.speech-lab-hardware-profile select');
    const status = node.querySelector('.speech-lab-hardware-status');
    const showProfile = () => {
        const selected = speechLabHardwareBackend(profile.value);
        let info = escapeHtml(t('config.speech_lab.hardware_selected')) + ': <strong>' + escapeHtml(speechLabHardwareLabel(selected)) + '</strong>';
        if (activeGPU) info += ' · ' + escapeHtml(t('config.speech_lab.hardware_active')) + ': <strong>' + escapeHtml(speechLabHardwareLabel(activeGPU)) + '</strong>';
        if (selected !== requestedGPU || (activeGPU && selected !== activeGPU)) {
            const fallback = selected === 'auto' && requestedGPU === 'auto' && activeGPU === 'cpu';
            info += '<div class="cfg-note-banner cfg-note-banner-warning">' + escapeHtml(t(fallback ? 'config.speech_lab.hardware_auto_fallback' : 'config.speech_lab.hardware_pending')) + '</div>';
        }
        status.innerHTML = info;
    };
    profile.addEventListener('change', showProfile);
    showProfile();
}

async function speechLabDeploymentAction(action) {
    if (speechLabPendingAction || speechLabSavingProfile) return false;
    const confirming = ['install', 'update', 'stop', 'remove'].includes(action);
    if (confirming) {
        const label = speechLabActionLabel(action);
        const message = action === 'stop' ? t('config.speech_lab.deployment_stop_confirm')
            : action === 'remove' ? t('config.speech_lab.deployment_remove_confirm')
            : t('config.speech_lab.deployment_confirm');
        if (!await showConfirm(label, message, {
            danger: true, confirmText: label, cancelText: t('common.btn_cancel')
        })) return false;
    }
    if (speechLabPendingAction || speechLabSavingProfile) return false;
    const operation = { action, polling: false };
    speechLabPendingAction = operation;
    speechLabRunningFeedback(operation);
    speechLabLockActions();
    const poll = async () => {
        if (operation.polling || speechLabPendingAction !== operation || document.hidden || !document.getElementById('speech_lab')) return;
        operation.polling = true;
        try {
            const status = await speechLabJSON(await fetch('/api/speech-lab/status'));
            if (speechLabPendingAction === operation) speechLabRunningFeedback(operation, status.deployment);
        } catch (_) {
            // Keep the last known progress; the action response reports the final outcome.
        } finally {
            operation.polling = false;
        }
    };
    const timer = setInterval(poll, 1500);
    const method = action === 'remove' ? 'DELETE' : 'POST';
    let succeeded = false;
    try {
        const response = await fetch('/api/speech-lab/deployment' + (action === 'remove' ? '' : '/' + action), {
            method, headers: { 'Content-Type': 'application/json' },
            body: confirming ? JSON.stringify({ confirm: true }) : undefined
        });
        const result = await speechLabJSON(response);
        if (result.deployment && speechLabStatus) speechLabStatus.deployment = result.deployment;
        succeeded = true;
        const message = t('config.speech_lab.action_done').replace('{action}', speechLabActionLabel(action));
        speechLabFeedback(message, 'success');
    } catch (error) {
        const message = t('config.speech_lab.action_failed').replace('{action}', speechLabActionLabel(action))
            .replace('{error}', error.message || t('config.speech_lab.apply_failed'));
        speechLabFeedback(message, 'warning');
    } finally {
        clearInterval(timer);
        speechLabPendingAction = null;
        await speechLabRefresh(false);
    }
    return succeeded;
}

function speechLabHardwareDirtyPaths() {
    if (window.AuraConfigState) {
        window.AuraConfigState.syncFromDOM();
        return window.AuraConfigState.dirtyPaths();
    }
    return typeof isDirty !== 'undefined' && isDirty ? ['*'] : [];
}

async function speechLabApplyHardwareProfile() {
    if (speechLabPendingAction || speechLabSavingProfile) return;
    const deployment = speechLabStatus?.deployment || {};
    if (deployment.managed !== true) {
        speechLabFeedback(t('config.speech_lab.external_hardware_help'), 'warning');
        return;
    }
    const dirtyPaths = speechLabHardwareDirtyPaths();
    if (dirtyPaths.some(path => path !== 'speech_lab.deployment.gpu_backend')) {
        speechLabFeedback(t('config.speech_lab.hardware_save_first'), 'warning');
        return;
    }
    if (dirtyPaths.includes('speech_lab.deployment.gpu_backend')) {
        speechLabSavingProfile = true;
        speechLabFeedback(t('config.speech_lab.hardware_saving'), 'info', true);
        speechLabLockActions();
        let saved = false;
        let saveError = '';
        try {
            saved = typeof saveConfig === 'function' && await saveConfig();
        } catch (error) {
            saveError = error.message || '';
        } finally {
            speechLabSavingProfile = false;
            speechLabRestoreActions();
        }
        if (!saved) {
            speechLabFeedback(t('config.speech_lab.hardware_save_failed') + (saveError ? ' ' + saveError : ''), 'warning');
            return;
        }
        speechLabFeedback(t('config.speech_lab.hardware_saved'), 'success');
    }
    const action = deployment.cleanup_available === true || String(deployment.state || 'disabled') !== 'disabled' ? 'update' : 'install';
    await speechLabDeploymentAction(action);
}

function speechLabRenderSuggestions() {
    const node = document.getElementById('speech-lab-suggestions');
    if (!node) return;
    if (!speechLabSuggestions) return node.replaceChildren();
    const pairs = speechLabSuggestions.suggested_pairs || speechLabSuggestions.suggested_presets || [];
    let html = '<div class="cfg-card"><div class="cfg-card-title">' + escapeHtml(t('config.speech_lab.suggestions')) + '</div>';
    html += '<div class="field-help">' + escapeHtml(t('config.speech_lab.heuristic')) + '</div>';
    if (!pairs.length) html += '<p>' + escapeHtml(t('config.speech_lab.no_suggestions')) + '</p>';
    pairs.slice(0, 4).forEach((pair, index) => {
        const label = pair.name || pair.id || [pair.asr_id, pair.tts_id].filter(Boolean).join(' + ');
        const details = [t('config.speech_lab.heuristic')];
        if (typeof pair.score === 'number' && Number.isFinite(pair.score)) details.push(t('config.speech_lab.suggestion_score').replace('{score}', String(pair.score)));
        if (typeof pair.reason === 'string' && pair.reason.trim()) details.push(pair.reason.trim());
        if (typeof pair.vram_gb === 'number' && Number.isFinite(pair.vram_gb)) details.push('VRAM ' + pair.vram_gb + ' GB');
        const disabled = !speechLabSuggestionAvailable(pair) || !speechLabStatus || speechLabDeploymentBusy(speechLabStatus.deployment || {});
        html += '<div><button type="button" class="cfg-chip btn-speech-lab" data-speech-lab-suggestion="' + index + '"' +
            (disabled ? ' disabled' : '') + ' title="' + escapeAttr(details.join(' · ')) + '" aria-describedby="speech-lab-suggestion-' + index + '">' +
            escapeHtml(label || t('config.speech_lab.suggestion')) + '</button>' +
            '<p class="field-help" id="speech-lab-suggestion-' + index + '">' + escapeHtml(details.join(' · ')) + '</p></div>';
    });
    const cautions = Array.isArray(speechLabSuggestions.caution) ? speechLabSuggestions.caution : [];
    cautions.slice(0, 3).forEach(item => {
        html += '<p class="field-help">' + escapeHtml(item.reason || String(item)) + '</p>';
    });
    node.innerHTML = html + '</div>';
    node.querySelectorAll('[data-speech-lab-suggestion]').forEach(button => {
        button.addEventListener('click', () => speechLabUseSuggestion(pairs[Number(button.dataset.speechLabSuggestion)]));
    });
}

function speechLabBackendVisible(backend) {
    return !!backend && (speechLabShowExperimental || backend.stable === true || backend.selected_variant?.stable === true ||
        (backend.variants || []).some(variant => variant.stable === true));
}

function speechLabSuggestionAvailable(pair) {
    const backends = speechLabCatalog?.backends || [];
    const asr = backends.find(item => item.id === pair.asr_id && speechLabIsASR(item));
    const tts = backends.find(item => item.id === pair.tts_id && speechLabIsTTS(item));
    return asr?.available === true && tts?.available === true && speechLabBackendVisible(asr) && speechLabBackendVisible(tts) && speechLabVoiceChoices(tts).voices.length > 0;
}

function speechLabUseSuggestion(pair) {
    if (!speechLabStatus || speechLabDeploymentBusy(speechLabStatus.deployment || {}) || !speechLabSuggestionAvailable(pair)) return;
    const asr = document.getElementById('speech-lab-asr');
    const tts = document.getElementById('speech-lab-tts');
    if (!asr || !tts) return;
    asr.value = pair.asr_id;
    tts.value = pair.tts_id;
    const backend = (speechLabCatalog.backends || []).find(item => item.id === pair.tts_id);
    const choices = speechLabVoiceChoices(backend);
    speechLabUpdateVoices(choices.voices.includes(choices.defaultVoice) ? choices.defaultVoice : choices.voices[0]);
    speechLabFeedback(t('config.speech_lab.suggestion_selected'));
    document.querySelector('.speech-lab-stack-actions button')?.focus();
}

function speechLabRenderStack() {
    const node = document.getElementById('speech-lab-stack');
    if (!node) return;
    if (!speechLabCatalog) return node.replaceChildren();
    const backends = (speechLabCatalog.backends || []).filter(speechLabBackendVisible);
    const tts = backends.filter(speechLabIsTTS);
    const asr = backends.filter(speechLabIsASR);
    let html = '<div class="cfg-card speech-lab-stack-editor"><div class="cfg-card-title">' + escapeHtml(t('config.speech_lab.stack')) + '</div>';
    const active = speechLabActiveCombination();
    if (active) {
        html += '<div id="speech-lab-active" class="cfg-note-banner cfg-note-banner-info"><strong>' + escapeHtml(t('config.speech_lab.active_combination')) + ':</strong> ' + escapeHtml(active) + '</div>';
    }
    html += '<div class="field-group speech-lab-stack-field"><label class="field-label" for="speech-lab-asr">ASR</label><select id="speech-lab-asr" class="field-select" onchange="speechLabUpdateStackAction()">' + speechLabOptions(asr, speechLabStatus && speechLabStatus.asr_id) + '</select></div>';
    html += '<div class="field-group speech-lab-stack-field"><label class="field-label" for="speech-lab-tts">TTS</label><select id="speech-lab-tts" class="field-select" onchange="speechLabUpdateVoices()">' + speechLabOptions(tts, speechLabStatus && speechLabStatus.tts_id) + '</select></div>';
    html += '<div class="field-group speech-lab-stack-field"><label class="field-label" for="speech-lab-voice">' + escapeHtml(t('config.speech_lab.voice')) + '</label><span class="field-help" id="speech-lab-voice-help"></span><select id="speech-lab-voice" class="field-select" aria-describedby="speech-lab-voice-help" onchange="speechLabUpdateStackAction()"></select></div>';
    const disabled = !speechLabStatus || speechLabDeploymentBusy(speechLabStatus.deployment || {}) ? ' disabled' : '';
    html += '<div class="speech-lab-experimental-row"><button type="button" id="speech-lab-experimental" class="toggle' +
        (speechLabShowExperimental ? ' on' : '') + '" aria-labelledby="speech-lab-experimental-label"' + disabled +
        ' onclick="speechLabToggleExperimental(!this.classList.contains(\'on\'))"></button>' +
        '<label id="speech-lab-experimental-label" for="speech-lab-experimental">' + escapeHtml(t('config.speech_lab.show_experimental')) + '</label></div>';
    html += '<div class="speech-lab-stack-actions"><button type="button" class="btn-save"' + disabled +
        ' onclick="speechLabApplyStack()">' + escapeHtml(t('config.speech_lab.apply_stack')) + '</button></div></div>';
    node.innerHTML = html;
    // Role, aria-checked and Space/Enter for the experimental switch.
    if (typeof enhanceConfigControls === 'function') enhanceConfigControls(node);
    speechLabUpdateVoices();
}

function speechLabStage(backend) {
    return String(backend?.stage || '').trim().toLowerCase();
}

function speechLabIsASR(backend) {
    return speechLabStage(backend) === 'asr';
}

function speechLabIsTTS(backend) {
    return speechLabStage(backend) === 'tts';
}

function speechLabOptions(items, selected) {
    return items.map(item => '<option value="' + escapeAttr(item.id) + '"' +
        (item.id === selected ? ' selected' : '') + (item.available === true ? '' : ' disabled') + '>' +
        escapeHtml(item.name || item.id) +
        (item.available === true ? '' : ' · ' + escapeHtml(t('config.speech_lab.model_unavailable'))) + '</option>').join('');
}

function speechLabVoiceChoices(backend) {
    const mode = String(backend.voice_mode || '').trim().toLowerCase() || 'fixed';
    const defaultVoice = String(backend.default_voice || '').trim();
    let voices = [...new Set((Array.isArray(backend.voices) ? backend.voices : [])
        .map(value => String(value || '').trim()).filter(Boolean))];
    if (mode === 'fixed') voices = defaultVoice ? [defaultVoice] : [];
    else if (mode === 'request' || mode === 'restart') {
        if (!voices.length && defaultVoice) voices = [defaultVoice];
    } else voices = [];
    return { mode, voices, defaultVoice };
}

function speechLabUpdateVoices(preferredVoice) {
    const ttsID = document.getElementById('speech-lab-tts')?.value;
    const backend = (speechLabCatalog?.backends || []).find(item => item.id === ttsID) || {};
    const voice = document.getElementById('speech-lab-voice');
    if (!voice) return;
    const { mode, voices, defaultVoice } = speechLabVoiceChoices(backend);
    const activeVoice = ttsID === speechLabStatus?.tts_id ? String(speechLabStatus?.voice || '').trim() : '';
    const selected = voices.includes(preferredVoice) ? preferredVoice : (voices.includes(activeVoice) ? activeVoice : (voices.includes(defaultVoice) ? defaultVoice : (voices[0] || '')));
    voice.innerHTML = voices.map(value => '<option value="' + escapeAttr(value) + '"' + (value === selected ? ' selected' : '') + '>' + escapeHtml(value) + '</option>').join('');
    voice.disabled = mode === 'fixed' || voices.length === 0 || speechLabDeploymentBusy(speechLabStatus?.deployment || {});
    const help = document.getElementById('speech-lab-voice-help');
    if (help) help.textContent = t('config.speech_lab.' + (['fixed', 'request', 'restart'].includes(mode) ? (voices.length ? 'voice_mode_' + mode : 'error_invalid_voice') : 'voice_mode_unsupported'));
    speechLabUpdateStackAction();
}

function speechLabStackSelectionValid() {
    const deployment = speechLabStatus?.deployment;
    if (!speechLabStatus?.enabled || (deployment?.managed && ['stopped', 'disabled'].includes(deployment.state))) return false;
    const pair = { asr_id: document.getElementById('speech-lab-asr')?.value, tts_id: document.getElementById('speech-lab-tts')?.value };
    const backend = (speechLabCatalog?.backends || []).find(item => item.id === pair.tts_id) || {};
    return speechLabSuggestionAvailable(pair) && speechLabVoiceChoices(backend).voices.includes(document.getElementById('speech-lab-voice')?.value);
}

function speechLabUpdateStackAction() {
    const button = document.querySelector('.speech-lab-stack-actions button');
    if (button) button.disabled = !speechLabStatus || speechLabDeploymentBusy(speechLabStatus.deployment || {}) || !speechLabStackSelectionValid();
}

function speechLabToggleExperimental(enabled) {
    speechLabShowExperimental = !!enabled;
    speechLabRenderStack();
    speechLabRenderSuggestions();
    document.getElementById('speech-lab-experimental')?.focus();
}

async function speechLabApplyStack() {
    if (speechLabPendingAction || speechLabSavingProfile) return;
    if (typeof isDirty !== 'undefined' && isDirty) {
        speechLabFeedback(t('config.speech_lab.save_first'), 'warning');
        return;
    }
    const request = {
        asr_id: document.getElementById('speech-lab-asr')?.value || '',
        tts_id: document.getElementById('speech-lab-tts')?.value || '',
        voice: document.getElementById('speech-lab-voice')?.value || ''
    };
    if (!speechLabStackSelectionValid()) {
        speechLabFeedback(t('config.speech_lab.select_stack'), 'warning');
        return;
    }
    const oldStack = (speechLabStatus?.asr_id || '—') + ' + ' + (speechLabStatus?.tts_id || '—') + ' + ' + (speechLabStatus?.voice || '—');
    const nextStack = request.asr_id + ' + ' + request.tts_id + ' + ' + (request.voice || '—');
    if (!await showConfirm(t('config.speech_lab.confirm').replace('{old}', oldStack).replace('{next}', nextStack))) return;
    if (speechLabPendingAction || speechLabSavingProfile) return;
    const operation = { action: 'stack' };
    speechLabPendingAction = operation;
    speechLabRunningFeedback(operation);
    speechLabLockActions();
    try {
        const response = await fetch('/api/speech-lab/stack', {
            method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request)
        });
        const result = await speechLabJSON(response);
        const message = result.message || t('config.speech_lab.applied');
        speechLabFeedback(message, 'success');
    } catch (error) {
        const message = error.message || t('config.speech_lab.apply_failed');
        speechLabFeedback(message, 'warning');
    } finally {
        speechLabPendingAction = null;
        await speechLabRefresh(false);
    }
}

window.renderSpeechLabSection = renderSpeechLabSection;
window.speechLabRefresh = speechLabRefresh;
window.speechLabApplyStack = speechLabApplyStack;
window.speechLabUpdateVoices = speechLabUpdateVoices;
window.speechLabUpdateStackAction = speechLabUpdateStackAction;
window.speechLabToggleExperimental = speechLabToggleExperimental;
window.speechLabDeploymentAction = speechLabDeploymentAction;
window.speechLabApplyHardwareProfile = speechLabApplyHardwareProfile;
