// cfg/virtual_desktop.js - Virtual Desktop config section module

let _virtualDesktopSection = null;

function vdCfgEnsureData() {
    if (!configData.virtual_desktop) configData.virtual_desktop = {};
    if (!configData.tools) configData.tools = {};
    if (!configData.tools.virtual_desktop) configData.tools.virtual_desktop = {};
    if (!configData.tools.office_document) configData.tools.office_document = {};
    if (!configData.tools.office_workbook) configData.tools.office_workbook = {};
    if (!configData.tools.qr_code) configData.tools.qr_code = {};
    if (typeof configData.tools.qr_code.enabled !== 'boolean') configData.tools.qr_code.enabled = false;
    if (typeof configData.tools.qr_code.readonly !== 'boolean') configData.tools.qr_code.readonly = true;
    const data = configData.virtual_desktop;
    if (!data.workspace_dir) data.workspace_dir = 'agent_workspace/virtual_desktop';
    if (!data.max_file_size_mb) data.max_file_size_mb = 50;
    if (!data.max_ws_clients) data.max_ws_clients = 8;
    if (!data.remote_max_session_minutes) data.remote_max_session_minutes = 60;
    if (!data.remote_idle_timeout_minutes) data.remote_idle_timeout_minutes = 5;
    if (typeof data.allow_generated_apps !== 'boolean') data.allow_generated_apps = true;
    if (typeof data.bookshelf_enabled !== 'boolean') data.bookshelf_enabled = true;
    if (typeof data.bookshelf_converter_path !== 'string') data.bookshelf_converter_path = '';
    if (!data.code_studio || typeof data.code_studio !== 'object') data.code_studio = {};
    if (typeof data.code_studio.allow_network !== 'boolean') data.code_studio.allow_network = false;
    if (typeof data.allow_agent_control === 'boolean') {
        configData.tools.virtual_desktop.enabled = data.allow_agent_control === true;
    }
    return data;
}
function renderVirtualDesktopSection(section) {
    if (section) _virtualDesktopSection = section; else section = _virtualDesktopSection;
    const data = vdCfgEnsureData();
    const enabled = data.enabled === true;
    let html = '<div class="cfg-section active">';
    html += '<div class="section-header">' + section.label + '</div>';
    html += '<div class="section-desc">' + section.desc + '</div>';
    html += vdCfgToggleRow('config.virtual_desktop.enabled_label', 'help.virtual_desktop.enabled', enabled, 'virtual_desktop.enabled', "vdCfgToggleEnabled(this)");
    html += vdCfgToggleRow('config.virtual_desktop.bookshelf_enabled_label', 'help.virtual_desktop.bookshelf_enabled', data.bookshelf_enabled === true, 'virtual_desktop.bookshelf_enabled');
    html += vdCfgField('config.virtual_desktop.bookshelf_converter_path_label', 'help.virtual_desktop.bookshelf_converter_path',
        '<input class="field-input" type="text" spellcheck="false" autocomplete="off" data-path="virtual_desktop.bookshelf_converter_path" value="' + escapeAttr(data.bookshelf_converter_path) + '">');
    html += vdCfgToggleRow('config.virtual_desktop.disk_management_enabled_label', 'help.virtual_desktop.disk_management_enabled', data.disk_management_enabled === true, 'virtual_desktop.disk_management_enabled');
    if (enabled) html += vdCfgDiskService();
    html += vdCfgHiddenToggle('tools.virtual_desktop.enabled', data.allow_agent_control === true);

    if (!enabled) {
        html += AuraConfigForm.emptyState({ title: t('config.virtual_desktop.disabled_notice'), desc: t('config.virtual_desktop.disabled_desc') });
        html += '</div>';
        document.getElementById('content').innerHTML = html;
        attachChangeListeners();
        return;
    }

    html += '<div class="cfg-note-banner cfg-note-banner-info">' + t('config.virtual_desktop.first_party_note') + '</div>';
    html += vdCfgToggleRow('config.virtual_desktop.readonly_label', 'help.virtual_desktop.readonly', data.readonly === true, 'virtual_desktop.readonly');
    html += vdCfgToggleRow('config.virtual_desktop.mailer_oauth_label', 'help.virtual_desktop.allow_mailer_oauth', data.allow_mailer_oauth === true, 'virtual_desktop.allow_mailer_oauth');
    html += vdCfgToggleRow('config.virtual_desktop.agent_control_label', 'help.virtual_desktop.allow_agent_control', data.allow_agent_control === true, 'virtual_desktop.allow_agent_control', "vdCfgToggleAgentControl(this)");
    html += vdCfgToggleRow('config.virtual_desktop.generated_apps_label', 'help.virtual_desktop.allow_generated_apps', data.allow_generated_apps !== false, 'virtual_desktop.allow_generated_apps');
    html += vdCfgToggleRow('config.virtual_desktop.python_jobs_label', 'help.virtual_desktop.allow_python_jobs', data.allow_python_jobs === true, 'virtual_desktop.allow_python_jobs');
    html += vdCfgToggleRow('config.virtual_desktop.serial_browser_label', 'help.virtual_desktop.serial_browser_enabled', data.serial_browser_enabled === true, 'virtual_desktop.serial_browser_enabled');
    html += vdCfgToggleRow('config.virtual_desktop.usb_browser_label', 'help.virtual_desktop.usb_browser_enabled', data.usb_browser_enabled === true, 'virtual_desktop.usb_browser_enabled');
    html += vdCfgToggleRow('config.virtual_desktop.serial_host_label', 'help.virtual_desktop.serial_host_enabled', data.serial_host_enabled === true, 'virtual_desktop.serial_host_enabled');
    html += vdCfgToggleRow('config.virtual_desktop.retronet_label', 'help.virtual_desktop.retronet_enabled', data.retronet_enabled === true, 'virtual_desktop.retronet_enabled');
    html += '<div class="cfg-note-banner cfg-note-banner-info">' + t('config.virtual_desktop.office_tools_note') + '</div>';
    html += '<div class="field-grid two-cols">';
    html += vdCfgToggleRow('config.virtual_desktop.office_document_label', 'help.virtual_desktop.office_document', configData.tools.office_document.enabled === true, 'tools.office_document.enabled');
    html += vdCfgToggleRow('config.virtual_desktop.office_document_readonly_label', 'help.virtual_desktop.office_document_readonly', configData.tools.office_document.readonly === true, 'tools.office_document.readonly');
    html += vdCfgToggleRow('config.virtual_desktop.office_workbook_label', 'help.virtual_desktop.office_workbook', configData.tools.office_workbook.enabled === true, 'tools.office_workbook.enabled');
    html += vdCfgToggleRow('config.virtual_desktop.office_workbook_readonly_label', 'help.virtual_desktop.office_workbook_readonly', configData.tools.office_workbook.readonly === true, 'tools.office_workbook.readonly');
    html += vdCfgToggleRow('config.virtual_desktop.qr_code_label', 'help.virtual_desktop.qr_code', configData.tools.qr_code.enabled === true, 'tools.qr_code.enabled');
    html += vdCfgToggleRow('config.virtual_desktop.qr_code_readonly_label', 'help.virtual_desktop.qr_code_readonly', configData.tools.qr_code.readonly === true, 'tools.qr_code.readonly');
    html += '</div>';

    html += '<div class="field-grid two-cols">';
    html += vdCfgField('config.virtual_desktop.workspace_dir_label', 'help.virtual_desktop.workspace_dir',
        '<input class="field-input" type="text" value="' + escapeAttr(data.workspace_dir || 'agent_workspace/virtual_desktop') + '" data-path="virtual_desktop.workspace_dir">');
    html += vdCfgField('config.virtual_desktop.max_file_size_label', 'help.virtual_desktop.max_file_size_mb',
        '<input class="field-input" type="number" min="1" max="1024" value="' + (data.max_file_size_mb || 50) + '" data-path="virtual_desktop.max_file_size_mb">');
    html += '</div>';

    html += '<div class="field-grid two-cols">';
    html += vdCfgField('config.virtual_desktop.max_ws_clients_label', 'help.virtual_desktop.max_ws_clients',
        '<input class="field-input" type="number" min="1" max="64" value="' + (data.max_ws_clients || 8) + '" data-path="virtual_desktop.max_ws_clients">');
    html += '</div>';

    html += '<div class="field-grid two-cols">';
    html += vdCfgField('config.virtual_desktop.remote_max_session_label', 'help.virtual_desktop.remote_max_session_minutes',
        '<input class="field-input" type="number" min="1" max="1440" value="' + (data.remote_max_session_minutes || 60) + '" data-path="virtual_desktop.remote_max_session_minutes">');
    html += vdCfgField('config.virtual_desktop.remote_idle_timeout_label', 'help.virtual_desktop.remote_idle_timeout_minutes',
        '<input class="field-input" type="number" min="1" max="120" value="' + (data.remote_idle_timeout_minutes || 5) + '" data-path="virtual_desktop.remote_idle_timeout_minutes">');
    html += '</div>';

    html += '<h3>' + t('config.virtual_desktop.code_studio_heading') + '</h3>';
    html += vdCfgToggleRow('config.virtual_desktop.code_studio_allow_network_label', 'help.virtual_desktop.code_studio_allow_network', data.code_studio.allow_network === true, 'virtual_desktop.code_studio.allow_network');

    html += vdCfgVideoStudio();
    html += vdCfgRetroGames();
    html += vdCfgUnkernel();
    html += vdCfgStorymaker();
    html += vdCfgAuraSaga();
    const infra = data.infra || {};
    html += '<h3>Infra</h3>';
    html += vdCfgToggleRow('config.infra.enabled', 'config.infra.help', infra.enabled === true, 'virtual_desktop.infra.enabled');
    html += vdCfgToggleRow('config.infra.read_only', 'config.infra.read_only_help', infra.read_only === true, 'virtual_desktop.infra.read_only');
    html += vdCfgToggleRow('config.infra.source_edit', 'config.infra.source_edit_help', infra.allow_source_edit === true, 'virtual_desktop.infra.allow_source_edit');
    html += vdCfgToggleRow('config.infra.control', 'config.infra.control_help', infra.allow_control === true, 'virtual_desktop.infra.allow_control');
    const radar = data.radar || {};
    html += '<h3>Radar</h3>';
    html += vdCfgToggleRow('config.radar.enabled', 'config.radar.help', radar.enabled !== false, 'virtual_desktop.radar.enabled');
    html += vdCfgToggleRow('config.radar.agent_access', 'config.radar.agent_access_help', radar.agent_access !== false, 'virtual_desktop.radar.agent_access');
    const layerling = data.layerling || {};
    html += '<h3>Layerling</h3>';
    html += vdCfgToggleRow('config.layerling.enabled', 'config.layerling.help', layerling.enabled === true, 'virtual_desktop.layerling.enabled');
    const layerlingAccessLabels = { off: t('config.layerling.off'), read: t('config.layerling.read'), write: t('config.layerling.write') };
    html += vdCfgField('config.layerling.access', 'config.layerling.access_help', '<select class="field-select" data-path="virtual_desktop.layerling.agent_access">' + Object.keys(layerlingAccessLabels).map(value => '<option value="' + value + '"' + ((layerling.agent_access || 'off') === value ? ' selected' : '') + '>' + layerlingAccessLabels[value] + '</option>').join('') + '</select>');
    html += '<div class="field-group">';
    html += '<button class="btn-save dc-test-btn" onclick="vdCfgTestDesktop()" id="vd-cfg-test-btn" data-config-action-draft="false">' + cfgIcon('monitor') + '<span>' + t('config.virtual_desktop.test_button') + '</span></button>';
    html += '<a class="btn-save dc-test-btn" href="/desktop">' + t('config.virtual_desktop.open_button') + '</a>';
    html += cfgActionResult.html('vd-cfg-result');
    html += '</div>';
    html += '</div>';
    document.getElementById('content').innerHTML = html;
    attachChangeListeners();
}

function vdCfgDiskService() {
    const text = key => escapeHtml(t('config.virtual_desktop.' + key));
    return `<section class="field-group vd-disk-service-setup" data-search-path="virtual_desktop.disk_service_setup" role="region" tabindex="-1" aria-labelledby="vd-disk-service-setup-label">
        <label class="field-label" id="vd-disk-service-setup-label" for="vd-disk-pairing-key">${text('disk_service_key')}</label>
        <div class="field-help" id="vd-disk-pairing-help">
            ${text('disk_service_key_help')}
            <a href="https://github.com/antibyte/AuraGo/blob/main/documentation/desktop-disk-management.md#host-setup" target="_blank" rel="noopener noreferrer">${text('disk_service_guide')}</a>
        </div>
        <input id="vd-disk-pairing-key" type="password" class="field-input" autocomplete="new-password" spellcheck="false" aria-describedby="vd-disk-pairing-help">
        <div class="cfg-actions-row">
            <button type="button" class="btn-save dc-test-btn" id="vd-disk-pairing-save" data-config-action-draft="false" onclick="vdCfgSaveDiskPairing()">${text('disk_service_save')}</button>
            <button type="button" class="btn-save dc-test-btn" id="vd-disk-service-check" data-config-action-draft="false" onclick="vdCfgCheckDiskService()">${text('disk_service_check')}</button>
        </div>
        ${cfgActionResult.html('vd-disk-pairing-result')}
        ${cfgActionResult.html('vd-disk-service-result')}
    </section>`;
}

async function vdCfgSaveDiskPairing() {
    const button = document.getElementById('vd-disk-pairing-save');
    if (!button || button.disabled) return;
    const input = document.getElementById('vd-disk-pairing-key');
    const value = window.AuraConfigState?.getUserEnteredSecret(input)?.trim() || '';
    const target = document.getElementById('vd-disk-pairing-result');
    if (!/^[0-9a-f]{64}$/i.test(value)) {
        cfgActionResult.show(target, 'error', t('config.virtual_desktop.disk_service_key_help'));
        input.focus();
        return;
    }
    cfgActionResult.show('vd-disk-service-result', '', '');
    const outcome = await cfgActionResult(button, () => fetch('/api/vault/secrets', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'desktop_disk_service_token', value })
    }), {
        target,
        lock: '#vd-disk-service-check',
        success: t('config.virtual_desktop.disk_service_saved'),
        failure: t('config.virtual_desktop.disk_service_save_failed'),
        interpret: outcome => ({ state: outcome.ok && outcome.body?.status === 'ok' ? 'success' : 'error', reason: '' })
    });
    if (!outcome.ok || !input.isConnected) return;
    if (input.value.trim() === value) input.value = '';
    await vdCfgCheckDiskService();
}

function vdCfgCheckDiskService() {
    const button = document.getElementById('vd-disk-service-check');
    if (!button || button.disabled) return;
    const reasons = ['disk_disabled', 'disk_unsupported', 'disk_unavailable', 'disk_pairing', 'disk_pairing_rejected'];
    return cfgActionResult(button, () => fetch('/api/desktop/disk-management', { credentials: 'same-origin', cache: 'no-store' }), {
        target: document.getElementById('vd-disk-service-result'),
        lock: '#vd-disk-pairing-save',
        success: t('config.virtual_desktop.disk_service_connected'),
        failure: t('config.integration_test.failure'),
        interpret: outcome => {
            if (outcome.state !== 'success') return { reason: '' };
            const reason = outcome.body?.reason;
            if (reasons.includes(reason)) {
                return { state: 'warning', reason: t('config.virtual_desktop.' + reason) };
            }
            return outcome.body?.inventory ? { reason: '' } : { state: 'error', reason: '' };
        }
    });
}

function vdCfgHiddenToggle(path, enabled) {
    return '<div class="toggle ' + (enabled ? 'on' : '') + ' pw-u-hidden" data-path="' + path + '" aria-hidden="true"></div>';
}

// A missing help key falls back to <label key>_help; no text, no help line.
function vdCfgHelpText(labelKey, helpKey) {
    return tOr(helpKey || (labelKey + '_help'), '');
}

function vdCfgToggleRow(labelKey, helpKey, enabled, path, onclick) {
    const helpText = vdCfgHelpText(labelKey, helpKey);
    const fieldClass = path === 'virtual_desktop.disk_management_enabled' ? ' vd-disk-management-toggle' : '';
    let html = '<div class="field-group' + fieldClass + '">';
    html += '<div class="field-label">' + t(labelKey) + '</div>';
    if (helpText) html += '<div class="field-help">' + helpText + '</div>';
    html += '<div class="toggle ' + (enabled ? 'on' : '') + '" data-path="' + path + '" onclick="' + (onclick || 'toggleBool(this)') + '"></div>';
    html += '</div>';
    return html;
}

function vdCfgField(labelKey, helpKey, inputHtml) {
    const helpText = vdCfgHelpText(labelKey, helpKey);
    let html = '<div class="field-group">';
    html += '<div class="field-label">' + t(labelKey) + '</div>';
    if (helpText) html += '<div class="field-help">' + helpText + '</div>';
    html += inputHtml;
    html += '</div>';
    return html;
}

// Flip the clicked switch first: state sync still reads it, so a stale one reverts the draft.
function vdCfgFlipToggle(el) {
    const on = !el.classList.contains('on');
    el.classList.toggle('on', on);
    el.setAttribute('aria-checked', String(on));
    return on;
}

function vdCfgToggleEnabled(el) {
    const data = vdCfgEnsureData();
    data.enabled = vdCfgFlipToggle(el);
    setDirty(true);
    renderVirtualDesktopSection(null);
}

function vdCfgToggleAgentControl(el) {
    const data = vdCfgEnsureData();
    data.allow_agent_control = vdCfgFlipToggle(el);
    configData.tools.virtual_desktop.enabled = data.allow_agent_control === true;
    setDirty(true);
    renderVirtualDesktopSection(null);
}

// Asks the running desktop, so it checks the saved configuration (runtime-only action).
function vdCfgTestDesktop() {
    return cfgActionResult(document.getElementById('vd-cfg-test-btn'), () => fetch('/api/desktop/bootstrap'), {
        target: 'vd-cfg-result',
        pending: t('config.virtual_desktop.loading'),
        success: t('config.virtual_desktop.status_ok'),
        warning: t('config.virtual_desktop.status_disabled'),
        failure: t('config.virtual_desktop.status_error'),
        interpret: outcome => outcome.state === 'success' && !(outcome.body && outcome.body.enabled) ? { state: 'warning', reason: '' } : {}
    });
}

function vdCfgVideoStudio() {
    const data = configData.video_studio || (configData.video_studio = {});
    // Plan mode is on unless the YAML switches it off (config.Load default).
    const plan = data.plan || (data.plan = {});
    if (typeof plan.enabled !== 'boolean') plan.enabled = true;
    const prefix = 'config.video_studio.';
    let html = '<h3>' + t(prefix + 'title') + '</h3><p class="field-help">' + t(prefix + 'help') + '</p>';
    html += '<div class="field-grid two-cols">';
    html += vdCfgToggleRow(prefix + 'enabled', '', data.enabled === true, 'video_studio.enabled');
    html += vdCfgToggleRow(prefix + 'readonly', '', data.readonly === true, 'video_studio.readonly');
    html += vdCfgField(prefix + 'ffmpeg', '', '<input class="field-input" type="text" value="' + escapeAttr(data.ffmpeg_path || '') + '" data-path="video_studio.ffmpeg_path">');
    // The server raises an export limit below 512 MB to 512 MB and never lets it exceed the project limit, so the
    // smallest useful value is min(512, project limit).
    const exportMin = Math.min(512, Number(data.max_project_size_mb) || 16384);
    for (const [name, label, fallback, min, max, help] of [
        ['max_asset_size_mb', 'asset_limit', 4096, 1, 32768],
        ['max_project_size_mb', 'project_limit', 16384, 1, 65536],
        ['max_export_size_mb', 'export_limit', 8192, exportMin, 65536, 'export_limit_help'],
        ['render_timeout_seconds', 'timeout', 7200, 30, 14400]
    ]) {
        html += vdCfgField(prefix + label, help ? prefix + help : '', '<input class="field-input" type="number" min="' + min + '" max="' + max + '" value="' + escapeAttr(String(data[name] || fallback)) + '" data-path="video_studio.' + name + '">');
    }
    const hwModes = { auto: t(prefix + 'hw_auto'), off: t(prefix + 'hw_off'), vaapi: 'VAAPI', qsv: 'Intel Quick Sync', nvenc: 'NVIDIA NVENC', amf: 'AMD AMF' };
    html += vdCfgField(prefix + 'hardware_encoding', prefix + 'hardware_encoding_help', '<select class="field-select" data-path="video_studio.hardware_encoding">' + Object.keys(hwModes).map(value => '<option value="' + value + '"' + ((data.hardware_encoding || 'auto') === value ? ' selected' : '') + '>' + escapeAttr(hwModes[value]) + '</option>').join('') + '</select>');
    html += vdCfgField(prefix + 'hardware_device', '', '<input class="field-input" type="text" placeholder="/dev/dri/renderD128" value="' + escapeAttr(data.hardware_device || '') + '" data-path="video_studio.hardware_device">');
    html += '</div><div class="field-group"><button type="button" id="vd-video-studio-btn" class="btn-save dc-test-btn" data-config-action-draft="false" onclick="vdCfgTestVideoStudio(this)">' + t(prefix + 'check') + '</button>' + cfgActionResult.html('vd-video-studio-result') + '</div>';
    html += '<h3>' + t(prefix + 'plan_title') + '</h3>';
    html += '<div class="field-grid two-cols">';
    html += vdCfgToggleRow(prefix + 'plan_enabled', prefix + 'plan_help', plan.enabled === true, 'video_studio.plan.enabled');
    html += '</div><div class="field-grid two-cols">';
    html += vdCfgField(prefix + 'plan_agent_provider', prefix + 'plan_agent_provider_help', '<select class="field-select" data-path="video_studio.plan.agent_provider" data-config-choice="providers" aria-label="' + escapeAttr(t(prefix + 'plan_agent_provider')) + '">' + cfgChoiceOptionsHTML('providers', helpTexts['video_studio.plan.agent_provider'] || {}, plan.agent_provider || '') + '</select>' + cfgChoiceHintHTML('providers'));
    html += vdCfgField(prefix + 'plan_agent_model', prefix + 'plan_agent_model_help', '<input class="field-input" type="text" spellcheck="false" autocomplete="off" value="' + escapeAttr(plan.agent_model || '') + '" data-path="video_studio.plan.agent_model">');
    html += vdCfgField(prefix + 'plan_max_daily_jobs', prefix + 'plan_max_daily_jobs_help', '<input class="field-input" type="number" min="1" max="1000" value="' + escapeAttr(String(plan.max_daily_jobs || 20)) + '" data-path="video_studio.plan.max_daily_jobs">');
    html += vdCfgField(prefix + 'plan_job_timeout', prefix + 'plan_job_timeout_help', '<input class="field-input" type="number" min="120" max="3600" value="' + escapeAttr(String(plan.job_timeout_seconds || 900)) + '" data-path="video_studio.plan.job_timeout_seconds">');
    html += '</div>';
    return html;
}

function vdCfgTestVideoStudio(button) {
    const prefix = 'config.video_studio.';
    if (hasUnsavedConfigChanges()) {
        cfgActionResult.show('vd-video-studio-result', 'warning', t(prefix + 'save_first'));
        return;
    }
    // The first check after a configuration change tests up to three hardware encoders (15 s each).
    return cfgActionResult(button, () => fetch('/api/desktop/video-studio/status', { signal: AbortSignal.timeout(60000) }), {
        target: 'vd-video-studio-result',
        pending: t(prefix + 'checking'),
        failure: t(prefix + 'unavailable'),
        interpret: outcome => {
            if (!outcome.ok) return {};
            const status = outcome.body || {};
            return status.enabled && status.desktop_enabled && status.ffmpeg_ready ? {} : { state: 'error', reason: '' };
        },
        success: outcome => {
            const status = outcome.body || {};
            let text = t(prefix + 'ready');
            if (status.encoder && status.encoder.name) text += ' ' + t(prefix + 'encoder').replace('{{name}}', status.encoder.name + (status.encoder.device ? ' (' + status.encoder.device + ')' : ''));
            return text;
        }
    });
}

function vdCfgRetroGames() {
    const data = configData.retro_games || (configData.retro_games = {});
    if (typeof data.enabled !== 'boolean') data.enabled = true;
    if (typeof data.agent_access !== 'boolean') data.agent_access = true;
    const prefix = 'config.retro_games.';
    let html = '<h3>' + t(prefix + 'title') + '</h3><p class="field-help">' + t(prefix + 'help') + '</p>';
    html += '<div class="field-grid two-cols">';
    html += vdCfgToggleRow(prefix + 'enabled', '', data.enabled === true, 'retro_games.enabled');
    html += vdCfgToggleRow(prefix + 'agent_access', '', data.agent_access === true, 'retro_games.agent_access');
    html += '</div><div class="field-group"><button type="button" id="vd-retro-games-btn" class="btn-save dc-test-btn" data-config-action-draft="false" onclick="vdCfgTestRetroGames(this)">' + t(prefix + 'check') + '</button>' + cfgActionResult.html('vd-retro-games-result') + '</div>';
    return html;
}

function vdCfgTestRetroGames(button) {
    const prefix = 'config.retro_games.';
    if (hasUnsavedConfigChanges()) {
        cfgActionResult.show('vd-retro-games-result', 'warning', t(prefix + 'save_first'));
        return;
    }
    // passive=1: a plain status request would start the first index download.
    return cfgActionResult(button, () => fetch('/api/desktop/retro-games/status?passive=1', { signal: AbortSignal.timeout(15000) }), {
        target: 'vd-retro-games-result',
        pending: t(prefix + 'checking'),
        failure: t(prefix + 'unavailable'),
        interpret: outcome => !outcome.ok || (outcome.body && outcome.body.enabled) ? {} : { state: 'error', reason: '' },
        success: outcome => {
            const status = outcome.body || {};
            const total = Number(status.total_games) || 0;
            if (total > 0) return t(prefix + 'status_ready').replace('{count}', total.toLocaleString(document.documentElement.lang || undefined));
            return t(prefix + (status.syncing ? 'status_building' : 'status_empty'));
        }
    });
}

function vdCfgUnkernel() {
    const data = configData.unkernel || (configData.unkernel = {});
    if (typeof data.enabled !== 'boolean') data.enabled = true;
    if (typeof data.agent_access !== 'boolean') data.agent_access = true;
    const net = data.network || (data.network = {});
    if (typeof net.enabled !== 'boolean') net.enabled = true;
    if (typeof net.allow_lan !== 'boolean') net.allow_lan = false;
    if (!Array.isArray(net.allowed_hosts)) net.allowed_hosts = [];
    const prefix = 'config.unkernel.';
    let html = '<h3>' + t(prefix + 'title') + '</h3><p class="field-help">' + t(prefix + 'help') + '</p>';
    html += '<div class="field-grid two-cols">';
    html += vdCfgToggleRow(prefix + 'enabled', '', data.enabled === true, 'unkernel.enabled');
    html += vdCfgToggleRow(prefix + 'agent_access', '', data.agent_access === true, 'unkernel.agent_access');
    html += vdCfgToggleRow(prefix + 'network_enabled', '', net.enabled === true, 'unkernel.network.enabled');
    html += vdCfgToggleRow(prefix + 'network_allow_lan', '', net.allow_lan === true, 'unkernel.network.allow_lan');
    html += '</div>';
    html += vdCfgField(prefix + 'network_allowed_hosts', '',
        '<textarea class="field-input" data-path="unkernel.network.allowed_hosts" data-type="array-lines" rows="3" placeholder="192.168.1.10:8080">' +
        escapeHtml(net.allowed_hosts.join('\n')) + '</textarea>');
    return html;
}

function vdCfgStorymaker() {
    const data = configData.storymaker || (configData.storymaker = {});
    if (typeof data.enabled !== 'boolean') data.enabled = true;
    const render = data.render || (data.render = {});
    const agent = data.agent || (data.agent = {});
    if (typeof agent.enabled !== 'boolean') agent.enabled = true;
    const prefix = 'config.storymaker.';
    let html = '<h3>' + t(prefix + 'title') + '</h3>';
    html += '<div class="field-grid two-cols">';
    html += vdCfgToggleRow(prefix + 'enabled', prefix + 'help', data.enabled === true, 'storymaker.enabled');
    html += '</div><div class="field-grid two-cols">';
    html += vdCfgField(prefix + 'timeout', prefix + 'timeout_help', '<input class="field-input" type="number" min="60" max="14400" value="' + escapeAttr(String(render.timeout_seconds || 3600)) + '" data-path="storymaker.render.timeout_seconds">');
    html += vdCfgField(prefix + 'max_duration', prefix + 'max_duration_help', '<input class="field-input" type="number" min="10" max="3600" value="' + escapeAttr(String(render.max_duration_seconds || 900)) + '" data-path="storymaker.render.max_duration_seconds">');
    html += vdCfgField(prefix + 'browser_path', prefix + 'browser_path_help', '<input class="field-input" type="text" spellcheck="false" autocomplete="off" value="' + escapeAttr(render.browser_path || '') + '" data-path="storymaker.render.browser_path">');
    const transports = { '': t(prefix + 'transport_auto'), png: 'PNG', webp: 'WebP', raw: 'RGBA', screenshot: 'Screenshot' };
    html += vdCfgField(prefix + 'transport', prefix + 'transport_help', '<select class="field-select" data-path="storymaker.render.transport">' + Object.keys(transports).map(value => '<option value="' + value + '"' + ((render.transport || '') === value ? ' selected' : '') + '>' + escapeAttr(transports[value]) + '</option>').join('') + '</select>');
    html += '</div><div class="field-group"><button type="button" id="vd-storymaker-btn" class="btn-save dc-test-btn" data-config-action-draft="false" onclick="vdCfgTestStorymaker(this)">' + t(prefix + 'check') + '</button>' + cfgActionResult.html('vd-storymaker-result') + '</div>';
    html += '<h3>' + t(prefix + 'agent_title') + '</h3>';
    html += '<div class="field-grid two-cols">';
    html += vdCfgToggleRow(prefix + 'agent_enabled', prefix + 'agent_help', agent.enabled === true, 'storymaker.agent.enabled');
    html += '</div><div class="field-grid two-cols">';
    html += vdCfgField(prefix + 'agent_provider', prefix + 'agent_provider_help', '<select class="field-select" data-path="storymaker.agent.provider" data-config-choice="providers" aria-label="' + escapeAttr(t(prefix + 'agent_provider')) + '">' + cfgChoiceOptionsHTML('providers', helpTexts['storymaker.agent.provider'] || {}, agent.provider || '') + '</select>' + cfgChoiceHintHTML('providers'));
    html += vdCfgField(prefix + 'agent_model', prefix + 'agent_model_help', '<input class="field-input" type="text" spellcheck="false" autocomplete="off" value="' + escapeAttr(agent.model || '') + '" data-path="storymaker.agent.model">');
    html += vdCfgField(prefix + 'agent_timeout', prefix + 'agent_timeout_help', '<input class="field-input" type="number" min="120" max="7200" value="' + escapeAttr(String(agent.job_timeout_seconds || 1800)) + '" data-path="storymaker.agent.job_timeout_seconds">');
    html += vdCfgField(prefix + 'agent_max_length', prefix + 'agent_max_length_help', '<input class="field-input" type="number" min="15" max="3600" value="' + escapeAttr(String(agent.max_length_seconds || 180)) + '" data-path="storymaker.agent.max_length_seconds">');
    html += vdCfgField(prefix + 'agent_max_daily_jobs', prefix + 'agent_max_daily_jobs_help', '<input class="field-input" type="number" min="1" max="1000" value="' + escapeAttr(String(agent.max_daily_jobs || 10)) + '" data-path="storymaker.agent.max_daily_jobs">');
    html += '</div>';
    return html;
}

function vdCfgAuraSaga() {
    const data = configData.aura_saga || (configData.aura_saga = {});
    const ai = data.ai || (data.ai = {});
    const narrator = data.narrator || (data.narrator = {});
    if (typeof ai.enabled !== 'boolean') ai.enabled = true;
    if (typeof narrator.enabled !== 'boolean') narrator.enabled = true;
    const numberOr = (value, fallback) => (typeof value === 'number' ? value : fallback);
    const prefix = 'config.aura_saga.';
    let html = '<h3>' + t(prefix + 'title') + '</h3><p class="field-help">' + t(prefix + 'help') + '</p>';
    html += '<div class="field-grid two-cols">';
    html += vdCfgToggleRow(prefix + 'ai_enabled', prefix + 'ai_help', ai.enabled === true, 'aura_saga.ai.enabled');
    html += vdCfgToggleRow(prefix + 'narrator_enabled', prefix + 'narrator_help', narrator.enabled === true, 'aura_saga.narrator.enabled');
    html += '</div><div class="field-grid two-cols">';
    html += vdCfgField(prefix + 'ai_provider', prefix + 'ai_provider_help', '<select class="field-select" data-path="aura_saga.ai.provider" data-config-choice="providers" aria-label="' + escapeAttr(t(prefix + 'ai_provider')) + '">' + cfgChoiceOptionsHTML('providers', helpTexts['aura_saga.ai.provider'] || {}, ai.provider || '') + '</select>' + cfgChoiceHintHTML('providers'));
    html += vdCfgField(prefix + 'ai_model', prefix + 'ai_model_help', '<input class="field-input" type="text" spellcheck="false" autocomplete="off" value="' + escapeAttr(ai.model || '') + '" data-path="aura_saga.ai.model">');
    html += vdCfgField(prefix + 'ai_max_calls', prefix + 'ai_max_calls_help', '<input class="field-input" type="number" min="0" max="100000" value="' + escapeAttr(String(numberOr(ai.max_calls_per_day, 400))) + '" data-path="aura_saga.ai.max_calls_per_day">');
    html += vdCfgField(prefix + 'narrator_cache', prefix + 'narrator_cache_help', '<input class="field-input" type="number" min="0" max="5000" value="' + escapeAttr(String(numberOr(narrator.cache_mb, 200))) + '" data-path="aura_saga.narrator.cache_mb">');
    html += vdCfgField(prefix + 'narrator_cloud_chars', prefix + 'narrator_cloud_chars_help', '<input class="field-input" type="number" min="0" max="5000000" value="' + escapeAttr(String(numberOr(narrator.max_daily_cloud_chars, 60000))) + '" data-path="aura_saga.narrator.max_daily_cloud_chars">');
    html += '</div>';
    return html;
}

function vdCfgTestStorymaker(button) {
    const prefix = 'config.storymaker.';
    if (hasUnsavedConfigChanges()) {
        cfgActionResult.show('vd-storymaker-result', 'warning', t(prefix + 'save_first'));
        return;
    }
    const missing = status => [!(status.ffmpeg && status.ffmpeg.ready) ? t(prefix + 'part_ffmpeg') : '', !(status.browser && (status.browser.ready || status.browser.can_download)) ? t(prefix + 'part_browser') : ''].filter(Boolean);
    // The status asks FFmpeg and launches the browser once (a cached probe), so allow it some time.
    return cfgActionResult(button, () => fetch('/api/desktop/storymaker/status', { signal: AbortSignal.timeout(60000) }), {
        target: 'vd-storymaker-result',
        pending: t(prefix + 'checking'),
        failure: t(prefix + 'unavailable'),
        interpret: outcome => {
            if (!outcome.ok) return {};
            const status = outcome.body || {};
            return status.enabled === false || missing(status).length ? { state: 'warning', reason: '' } : {};
        },
        warning: outcome => {
            const status = (outcome && outcome.body) || {};
            return status.enabled === false ? t(prefix + 'disabled') : t(prefix + 'missing').replace('{missing}', missing(status).join(', '));
        },
        success: t(prefix + 'ready')
    });
}
