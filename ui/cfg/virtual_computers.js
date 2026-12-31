// cfg/virtual_computers.js - Virtual Computers config section module

let _virtualComputersSection = null;
let _vcSudoPasswordStored = null;
let _vcSudoPasswordStatusGeneration = 0;
let _vcActionsRoot = null;

function vcCfgEnsureData() {
    if (!configData.virtual_computers) configData.virtual_computers = {};
    if (!configData.virtual_computers.control_plane) configData.virtual_computers.control_plane = {};
	if (!configData.virtual_computers.storage) configData.virtual_computers.storage = {};
	if (!configData.virtual_computers.agent_control) configData.virtual_computers.agent_control = {};
	if (!configData.virtual_computers.agent_control.network) configData.virtual_computers.agent_control.network = {};
	if (!configData.virtual_computers.agent_control.credentials) configData.virtual_computers.agent_control.credentials = {};
    if (!configData.tools) configData.tools = {};
    if (!configData.tools.virtual_computers) configData.tools.virtual_computers = {};
    const data = configData.virtual_computers;
    const cp = data.control_plane;
	const storage = data.storage;
	const agentControl = data.agent_control;
    if (!data.provider) data.provider = 'boring_computers';
    if (!data.default_template) data.default_template = 'python';
    if (!data.default_ttl_seconds) data.default_ttl_seconds = 600;
    if (!data.max_ttl_seconds) data.max_ttl_seconds = 900;
    if (!data.max_running_machines) data.max_running_machines = 3;
    if (!data.max_forks) data.max_forks = 3;
    if (!cp.mode) cp.mode = 'ssh_host';
    if (!cp.ssh_port) cp.ssh_port = 22;
    if (!cp.install_dir) cp.install_dir = '/opt/boring-computers';
    if (!cp.boringd_url) cp.boringd_url = 'http://127.0.0.1:18082';
	if (!storage.mode) storage.mode = 'managed_garage';
	if (!storage.bucket) storage.bucket = 'boring-volumes';
	if (!storage.volume_quota_mb) storage.volume_quota_mb = 2048;
	if (!storage.volume_max_ttl_days) storage.volume_max_ttl_days = 30;
	if (typeof storage.use_ssl !== 'boolean') storage.use_ssl = storage.mode === 'external_s3';
	if (!agentControl.default_template) agentControl.default_template = 'desktop';
	if (!agentControl.max_active_workspaces) agentControl.max_active_workspaces = 2;
	if (!agentControl.idle_ttl_seconds) agentControl.idle_ttl_seconds = 600;
	if (!agentControl.max_workspace_seconds) agentControl.max_workspace_seconds = 7200;
	if (!agentControl.max_job_seconds) agentControl.max_job_seconds = 3600;
	if (!agentControl.max_job_output_mb) agentControl.max_job_output_mb = 4;
	if (!agentControl.jobs_per_workspace) agentControl.jobs_per_workspace = 2;
	if (!agentControl.browser_sessions_per_workspace) agentControl.browser_sessions_per_workspace = 1;
	if (!agentControl.network.default_profile) agentControl.network.default_profile = 'internet_lan';
	if (!Array.isArray(agentControl.network.allowed_private_cidrs)) agentControl.network.allowed_private_cidrs = [];
	if (typeof agentControl.credentials.enabled !== 'boolean') agentControl.credentials.enabled = true;
	if (!agentControl.credentials.grant_ttl_seconds) agentControl.credentials.grant_ttl_seconds = 900;
    return data;
}

function vcCfgAgentProviderOptions(selectedProvider) {
    const providers = configGeneralProviders(typeof providersCache !== 'undefined' && Array.isArray(providersCache) ? providersCache : [])
        .filter(function(provider) {
            const baseURL = String(provider.base_url || '').trim().replace(/\/+$/, '').toLowerCase();
            return String(provider.type || '').trim().toLowerCase() === 'anthropic' &&
                String(provider.auth_type || 'api_key').trim().toLowerCase() !== 'oauth2' &&
                (baseURL === '' || baseURL === 'https://api.anthropic.com' || baseURL === 'https://api.anthropic.com/v1');
        });
    let html = '<option value="">' + escapeAttr(t('config.virtual_computers.agent_provider_none')) + '</option>';
    providers.forEach(function(provider) {
        const id = String(provider.id || '').trim();
        if (!id) return;
        const configured = Boolean(provider.api_key);
        const name = String(provider.name || id);
        const model = String(provider.model || '').trim();
        const label = name + (model ? ' — ' + model : '') + (configured ? '' : ' — ' + t('config.virtual_computers.agent_provider_key_missing'));
        html += '<option value="' + escapeAttr(id) + '"' + (id === selectedProvider ? ' selected' : '') + (configured ? '' : ' disabled') + '>' + escapeAttr(label) + '</option>';
    });
    html += configPreservedProviderOptionHTML(selectedProvider, providers);
    return html;
}

function renderVirtualComputersSection(section) {
    if (section) _virtualComputersSection = section; else section = _virtualComputersSection;
    const data = vcCfgEnsureData();
    const cp = data.control_plane || {};
    const enabled = data.enabled === true;
    const mode = cp.mode || 'ssh_host';
    const isLocalHost = mode === 'local_host';

    let html = '<div class="cfg-section active">';
    html += '<div class="section-header">' + section.label + '</div>';
    html += '<div class="section-desc">' + section.desc + '</div>';
    html += vcCfgToggleRow('config.virtual_computers.enabled_label', 'help.virtual_computers.enabled', enabled, 'virtual_computers.enabled', 'toggle-enabled');

    if (!enabled) {
        html += '<div class="wh-notice"><span>i</span><div>';
        html += '<strong>' + t('config.virtual_computers.disabled_notice') + '</strong><br>';
        html += '<small>' + t('config.virtual_computers.disabled_desc') + '</small>';
        html += '</div></div>';
        html += '</div>';
        document.getElementById('content').innerHTML = html;
        vcCfgWireActions(document.getElementById('content'));
        attachChangeListeners();
        return;
    }

    html += '<div class="cfg-note-banner cfg-note-banner-info">' + t('config.virtual_computers.private_note') + '</div>';
    html += vcCfgToggleRow('config.virtual_computers.readonly_label', 'help.virtual_computers.readonly', data.readonly === true, 'virtual_computers.readonly');
    html += vcCfgToggleRow('config.virtual_computers.tool_enabled_label', 'help.virtual_computers.tool_enabled', configData.tools.virtual_computers.enabled === true, 'tools.virtual_computers.enabled');
    html += vcCfgToggleRow('config.virtual_computers.auto_setup_label', 'help.virtual_computers.auto_setup', data.auto_setup === true, 'virtual_computers.auto_setup');

	const agentControl = data.agent_control || {};
	const agentNetwork = agentControl.network || {};
	const agentCredentials = agentControl.credentials || {};
	html += '<div class="field-group">';
	html += '<div class="field-group-title">' + t('config.virtual_computers.agent_control_title') + '</div>';
	html += '<div class="field-group-desc">' + t('config.virtual_computers.agent_control_desc') + '</div>';
	html += vcCfgToggleRow('config.virtual_computers.agent_control_enabled_label', 'help.virtual_computers.agent_control_enabled', agentControl.enabled === true, 'virtual_computers.agent_control.enabled', 'toggle-agent-control');
	if (agentControl.enabled === true) {
		html += '<div class="cfg-note-banner cfg-note-banner-info">' + t('config.virtual_computers.agent_control_gate_note') + '</div>';
		html += '<div class="field-grid two-cols">';
		html += vcCfgToggleRow('config.virtual_computers.native_apps_label', 'help.virtual_computers.native_apps', agentControl.native_apps_enabled === true, 'virtual_computers.agent_control.native_apps_enabled');
		html += vcCfgField('config.virtual_computers.agent_control_template_label', 'help.virtual_computers.agent_control_template',
			'<select class="field-select" data-path="virtual_computers.agent_control.default_template"><option value="desktop"' + ((agentControl.default_template || 'desktop') === 'desktop' ? ' selected' : '') + '>desktop</option><option value="python"' + (agentControl.default_template === 'python' ? ' selected' : '') + '>python</option></select>');
		html += vcCfgField('config.virtual_computers.agent_control_max_workspaces_label', 'help.virtual_computers.agent_control_max_workspaces',
			'<input class="field-input" type="number" min="1" max="16" data-path="virtual_computers.agent_control.max_active_workspaces" value="' + escapeAttr(agentControl.max_active_workspaces || 2) + '">');
		html += vcCfgField('config.virtual_computers.agent_control_idle_ttl_label', 'help.virtual_computers.agent_control_idle_ttl',
			'<input class="field-input" type="number" min="30" max="900" data-path="virtual_computers.agent_control.idle_ttl_seconds" value="' + escapeAttr(agentControl.idle_ttl_seconds || 600) + '">');
		html += vcCfgField('config.virtual_computers.agent_control_max_workspace_label', 'help.virtual_computers.agent_control_max_workspace',
			'<input class="field-input" type="number" min="60" max="86400" data-path="virtual_computers.agent_control.max_workspace_seconds" value="' + escapeAttr(agentControl.max_workspace_seconds || 7200) + '">');
		html += vcCfgField('config.virtual_computers.agent_control_max_job_label', 'help.virtual_computers.agent_control_max_job',
			'<input class="field-input" type="number" min="1" max="86400" data-path="virtual_computers.agent_control.max_job_seconds" value="' + escapeAttr(agentControl.max_job_seconds || 3600) + '">');
		html += vcCfgField('config.virtual_computers.agent_control_output_label', 'help.virtual_computers.agent_control_output',
			'<input class="field-input" type="number" min="1" max="64" data-path="virtual_computers.agent_control.max_job_output_mb" value="' + escapeAttr(agentControl.max_job_output_mb || 4) + '">');
		html += vcCfgField('config.virtual_computers.agent_control_jobs_label', 'help.virtual_computers.agent_control_jobs',
			'<input class="field-input" type="number" min="1" max="2" data-path="virtual_computers.agent_control.jobs_per_workspace" value="' + escapeAttr(agentControl.jobs_per_workspace || 2) + '">');
		html += vcCfgField('config.virtual_computers.agent_control_browsers_label', 'help.virtual_computers.agent_control_browsers',
			'<input class="field-input" type="number" min="1" max="1" data-path="virtual_computers.agent_control.browser_sessions_per_workspace" value="' + escapeAttr(agentControl.browser_sessions_per_workspace || 1) + '">');
		html += vcCfgField('config.virtual_computers.agent_control_network_label', 'help.virtual_computers.agent_control_network',
			'<select class="field-select" data-path="virtual_computers.agent_control.network.default_profile"><option value="internet_lan" selected>internet_lan</option></select>');
		html += '</div>';
		html += vcCfgField('config.virtual_computers.agent_control_cidrs_label', 'help.virtual_computers.agent_control_cidrs',
			'<textarea class="field-input" rows="3" data-path="virtual_computers.agent_control.network.allowed_private_cidrs" data-type="array-lines" placeholder="192.168.10.0/24">' + escapeHtml((agentNetwork.allowed_private_cidrs || []).join('\n')) + '</textarea>');
		if (!agentNetwork.allowed_private_cidrs || agentNetwork.allowed_private_cidrs.length === 0) {
			html += '<div class="cfg-note-banner cfg-note-banner-warning">' + t('config.virtual_computers.agent_control_no_lan_warning') + '</div>';
		}
		html += '<div class="field-grid two-cols">';
		html += vcCfgToggleRow('config.virtual_computers.agent_control_credentials_label', 'help.virtual_computers.agent_control_credentials', agentCredentials.enabled === true, 'virtual_computers.agent_control.credentials.enabled');
		html += vcCfgField('config.virtual_computers.agent_control_grant_ttl_label', 'help.virtual_computers.agent_control_grant_ttl',
			'<input class="field-input" type="number" min="60" max="3600" data-path="virtual_computers.agent_control.credentials.grant_ttl_seconds" value="' + escapeAttr(agentCredentials.grant_ttl_seconds || 900) + '">');
		html += '</div>';
	}
	html += '</div>';

    html += '<div class="field-group">';
    html += '<div class="field-group-title">' + t('config.virtual_computers.control_plane_title') + '</div>';
    html += '<div class="field-group-desc">' + t('config.virtual_computers.control_plane_desc') + '</div>';
    html += '<div class="field-grid two-cols">';
    html += vcCfgField('config.virtual_computers.provider_label', 'help.virtual_computers.provider',
        '<select class="field-select" data-path="virtual_computers.provider"><option value="boring_computers" selected>boring_computers</option></select>');
    html += vcCfgField('config.virtual_computers.mode_label', 'help.virtual_computers.mode',
        '<select class="field-select" data-path="virtual_computers.control_plane.mode" data-vc-change="mode">' +
        '<option value="ssh_host"' + (mode === 'ssh_host' ? ' selected' : '') + '>' + t('config.virtual_computers.mode_ssh_host') + '</option>' +
        '<option value="local_host"' + (isLocalHost ? ' selected' : '') + '>' + t('config.virtual_computers.mode_local_host') + '</option>' +
        '</select>');
    if (isLocalHost) {
        html += '</div>';
        html += '<div class="cfg-note-banner cfg-note-banner-info">' + t('config.virtual_computers.local_host_note') + '</div>';
        html += '<div class="field-group">';
        html += '<div class="field-label">' + t('config.virtual_computers.sudo_password_label') + '</div>';
        html += '<div class="field-help">' + t('help.virtual_computers.sudo_password') + '</div>';
        html += '<div class="cfg-password-row">';
        html += '<div class="password-wrap cfg-password-input">';
        html += '<input class="field-input cfg-secret-input" type="password" id="vc-sudo-password-input" value="" autocomplete="off">';
        html += '<button type="button" class="password-toggle" data-visible="false" data-vc-action="toggle-password">' + EYE_OPEN_SVG + '</button>';
        html += '</div>';
        html += '<button type="button" id="vc-sudo-save-btn" class="btn-save cfg-save-btn" data-vc-action="save-sudo-password">' + t('config.virtual_computers.save_vault') + '</button>';
        html += cfgActionResult.html('vc-sudo-save-result');
        html += '</div>';
        html += cfgStatusBanner.html('vc-sudo-password-status', _vcSudoPasswordStored === true ? 'connected' : (_vcSudoPasswordStored === false ? 'unconfigured' : 'checking'), {
            label: _vcSudoPasswordStored === true ? t('config.virtual_computers.sudo_password_stored') : (_vcSudoPasswordStored === false ? t('config.virtual_computers.sudo_password_missing') : t('config.virtual_computers.status_loading'))
        });
        html += '</div>';
        html += '<div class="field-grid two-cols">';
    } else {
        html += vcCfgField('config.virtual_computers.host_label', 'help.virtual_computers.host',
            '<input class="field-input" type="text" data-path="virtual_computers.control_plane.host" value="' + escapeAttr(cp.host || '') + '" placeholder="vm-host.local">');
        html += vcCfgField('config.virtual_computers.ssh_port_label', 'help.virtual_computers.ssh_port',
            '<input class="field-input" type="number" min="1" max="65535" data-path="virtual_computers.control_plane.ssh_port" value="' + escapeAttr(cp.ssh_port || 22) + '">');
        html += vcCfgField('config.virtual_computers.credential_id_label', 'help.virtual_computers.credential_id',
            '<input class="field-input" type="text" data-path="virtual_computers.control_plane.credential_id" value="' + escapeAttr(cp.credential_id || '') + '" placeholder="credential-id">');
    }
    html += vcCfgField('config.virtual_computers.install_dir_label', 'help.virtual_computers.install_dir',
        '<input class="field-input" type="text" data-path="virtual_computers.control_plane.install_dir" value="' + escapeAttr(cp.install_dir || '/opt/boring-computers') + '">');
    html += vcCfgField('config.virtual_computers.boringd_url_label', 'help.virtual_computers.boringd_url',
        '<input class="field-input" type="url" data-path="virtual_computers.control_plane.boringd_url" value="' + escapeAttr(cp.boringd_url || 'http://127.0.0.1:18082') + '">');
    html += '</div>';
    html += '</div>';

	const storage = data.storage || {};
	const storageMode = (storage.mode || 'managed_garage') === 'external_s3' ? 'external_s3' : 'managed_garage';
	const installDir = (cp.install_dir || '/opt/boring-computers').replace(/\/+$/, '');
	html += '<div class="field-group">';
	html += '<div class="field-group-title">' + t('config.virtual_computers.storage_title') + '</div>';
	html += '<div class="field-group-desc">' + t('config.virtual_computers.storage_desc') + '</div>';
	html += '<div class="field-grid two-cols">';
	html += vcCfgField('config.virtual_computers.storage_mode_label', 'help.virtual_computers.storage_mode',
		'<select class="field-select" data-path="virtual_computers.storage.mode" data-vc-change="storage-mode">' +
		'<option value="managed_garage"' + (storageMode === 'managed_garage' ? ' selected' : '') + '>' + escapeAttr(t('config.virtual_computers.storage_mode_managed')) + '</option>' +
		'<option value="external_s3"' + (storageMode === 'external_s3' ? ' selected' : '') + '>' + escapeAttr(t('config.virtual_computers.storage_mode_external')) + '</option>' +
		'</select>');
	html += '</div>';
	if (storageMode === 'managed_garage') {
		html += '<div class="field-help" id="vc-storage-managed-note">' + t('config.virtual_computers.storage_managed_note') + '</div>';
		html += '<div class="field-grid two-cols">';
		html += vcCfgField('config.virtual_computers.storage_managed_endpoint_label', 'help.virtual_computers.storage_managed_endpoint',
			'<input class="field-input" type="text" value="127.0.0.1:3900" disabled readonly>');
		html += vcCfgField('config.virtual_computers.storage_managed_path_label', 'help.virtual_computers.storage_managed_path',
			'<input class="field-input" type="text" value="' + escapeAttr(installDir + '/data/sidecars/garage') + '" disabled readonly>');
		html += vcCfgField('config.virtual_computers.storage_managed_image_label', 'help.virtual_computers.storage_managed_image',
			'<input class="field-input" type="text" value="dxflrs/garage:v2.3.0" disabled readonly>');
		html += '</div>';
		html += '<div class="field-help">' + t('config.virtual_computers.storage_managed_single_node_warn') + '</div>';
		html += '<div class="field-help">' + t('config.virtual_computers.storage_managed_creds_note') + '</div>';
	} else {
		html += '<div class="field-grid two-cols">';
		html += vcCfgField('config.virtual_computers.storage_endpoint_label', 'help.virtual_computers.storage_endpoint',
			'<input class="field-input" type="text" data-path="virtual_computers.storage.endpoint" value="' + escapeAttr(storage.endpoint || '') + '" placeholder="minio.local:9000">');
		html += vcCfgField('config.virtual_computers.storage_bucket_label', 'help.virtual_computers.storage_bucket',
			'<input class="field-input" type="text" data-path="virtual_computers.storage.bucket" value="' + escapeAttr(storage.bucket || 'boring-volumes') + '">');
		html += vcCfgField('config.virtual_computers.storage_region_label', 'help.virtual_computers.storage_region',
			'<input class="field-input" type="text" data-path="virtual_computers.storage.region" value="' + escapeAttr(storage.region || '') + '">');
		html += vcCfgToggleRow('config.virtual_computers.storage_ssl_label', 'help.virtual_computers.storage_ssl', storage.use_ssl === true, 'virtual_computers.storage.use_ssl');
		html += '</div>';
		html += '<div class="field-label">' + t('config.virtual_computers.s3_access_key_label') + '</div>';
		html += '<div class="field-help">' + t('help.virtual_computers.s3_access_key') + '</div>';
		html += '<div class="cfg-secret-row"><div class="password-wrap cfg-password-input">';
		html += '<input class="field-input cfg-secret-input" type="password" id="vc-s3-access-input" data-path="virtual_computers.s3_access_key_id" value="' + escapeAttr(cfgSecretValue(data.s3_access_key_id)) + '" placeholder="' + escapeAttr(cfgSecretPlaceholder(data.s3_access_key_id, 'access-key')) + '" autocomplete="off">';
		html += '<button type="button" class="password-toggle" data-visible="false" data-vc-action="toggle-password">' + EYE_OPEN_SVG + '</button></div></div>';
		html += '<div class="field-label">' + t('config.virtual_computers.s3_secret_key_label') + '</div>';
		html += '<div class="field-help">' + t('help.virtual_computers.s3_secret_key') + '</div>';
		html += '<div class="cfg-secret-row"><div class="password-wrap cfg-password-input">';
		html += '<input class="field-input cfg-secret-input" type="password" id="vc-s3-secret-input" data-path="virtual_computers.s3_secret_key" value="' + escapeAttr(cfgSecretValue(data.s3_secret_key)) + '" placeholder="' + escapeAttr(cfgSecretPlaceholder(data.s3_secret_key, 'secret-key')) + '" autocomplete="off">';
		html += '<button type="button" class="password-toggle" data-visible="false" data-vc-action="toggle-password">' + EYE_OPEN_SVG + '</button></div></div>';
	}
	html += '<div class="field-grid two-cols">';
	html += vcCfgField('config.virtual_computers.volume_quota_label', 'help.virtual_computers.volume_quota_mb',
		'<input class="field-input" type="number" min="64" max="65536" data-path="virtual_computers.storage.volume_quota_mb" value="' + escapeAttr(storage.volume_quota_mb || 2048) + '">');
	html += vcCfgField('config.virtual_computers.volume_max_ttl_label', 'help.virtual_computers.volume_max_ttl_days',
		'<input class="field-input" type="number" min="1" max="365" data-path="virtual_computers.storage.volume_max_ttl_days" value="' + escapeAttr(storage.volume_max_ttl_days || 30) + '">');
	html += '</div>';
	html += '<button class="btn-save dc-test-btn" data-vc-action="test-storage" id="vc-storage-test-btn" data-config-action-draft="true">' + t('config.virtual_computers.storage_test_button') + '</button>';
	html += cfgActionResult.html('vc-storage-test-result');
	html += '<div id="vc-storage-test-lock" class="field-help"></div></div>';

    html += '<div class="field-group">';
    html += '<div class="field-group-title">' + t('config.virtual_computers.limits_title') + '</div>';
    html += '<div class="field-grid two-cols">';
    html += vcCfgField('config.virtual_computers.default_template_label', 'help.virtual_computers.default_template',
        '<select class="field-select" data-path="virtual_computers.default_template">' +
        '<option value="python"' + ((data.default_template || 'python') === 'python' ? ' selected' : '') + '>python</option>' +
        '<option value="desktop"' + (data.default_template === 'desktop' ? ' selected' : '') + '>desktop</option>' +
        '</select>');
    html += vcCfgField('config.virtual_computers.default_ttl_label', 'help.virtual_computers.default_ttl_seconds',
        '<input class="field-input" type="number" min="15" max="900" data-path="virtual_computers.default_ttl_seconds" value="' + escapeAttr(data.default_ttl_seconds || 600) + '">');
    html += vcCfgField('config.virtual_computers.max_ttl_label', 'help.virtual_computers.max_ttl_seconds',
        '<input class="field-input" type="number" min="15" max="900" data-path="virtual_computers.max_ttl_seconds" value="' + escapeAttr(data.max_ttl_seconds || 900) + '">');
    html += vcCfgField('config.virtual_computers.max_running_label', 'help.virtual_computers.max_running_machines',
        '<input class="field-input" type="number" min="1" max="50" data-path="virtual_computers.max_running_machines" value="' + escapeAttr(data.max_running_machines || 3) + '">');
    html += vcCfgField('config.virtual_computers.max_forks_label', 'help.virtual_computers.max_forks',
        '<input class="field-input" type="number" min="0" max="50" data-path="virtual_computers.max_forks" value="' + escapeAttr(data.max_forks || 3) + '">');
    html += '</div>';
    html += '</div>';

    html += '<div class="field-group">';
    html += '<div class="field-group-title">' + t('config.virtual_computers.gates_title') + '</div>';
    html += '<div class="field-grid two-cols">';
    html += vcCfgToggleRow('config.virtual_computers.allow_internet_label', 'help.virtual_computers.allow_internet', data.allow_internet === true, 'virtual_computers.allow_internet');
    html += vcCfgToggleRow('config.virtual_computers.allow_persistent_label', 'help.virtual_computers.allow_persistent', data.allow_persistent === true, 'virtual_computers.allow_persistent');
    html += vcCfgToggleRow('config.virtual_computers.allow_publish_label', 'help.virtual_computers.allow_publish', data.allow_publish === true, 'virtual_computers.allow_publish');
    html += vcCfgToggleRow('config.virtual_computers.allow_volumes_label', 'help.virtual_computers.allow_volumes', data.allow_volumes === true, 'virtual_computers.allow_volumes');
    html += vcCfgToggleRow('config.virtual_computers.allow_agent_tasks_label', 'help.virtual_computers.allow_agent_tasks', data.allow_agent_tasks === true, 'virtual_computers.allow_agent_tasks', 'toggle-agent-tasks');
    html += '</div>';
    html += '</div>';

    html += '<div class="field-group">';
    html += '<div class="field-group-title">' + t('config.virtual_computers.agent_provider_title') + '</div>';
    html += '<label class="field-label" for="vc-agent-provider-select">' + t('config.virtual_computers.agent_provider_label') + '</label>';
    html += '<div class="field-help" id="vc-agent-provider-help">' + t('help.virtual_computers.agent_provider') + '</div>';
    html += '<select class="field-select" id="vc-agent-provider-select" aria-describedby="vc-agent-provider-help" data-path="virtual_computers.agent_provider"' + (data.allow_agent_tasks === true ? '' : ' disabled') + '>';
    html += vcCfgAgentProviderOptions(String(data.agent_provider || '').trim());
    html += '</select>';
    html += '</div>';

    html += '<div class="field-group">';
    html += '<div class="field-label">' + t('config.virtual_computers.boring_token_label') + '</div>';
    html += '<div class="field-help">' + t('help.virtual_computers.boring_token') + '</div>';
    html += '<div class="cfg-secret-row">';
    html += '<div class="password-wrap cfg-password-input">';
    html += '<input class="field-input cfg-secret-input" type="password" id="vc-boring-token-input" data-path="virtual_computers.boring_token" value="' + escapeAttr(cfgSecretValue(data.boring_token)) + '" placeholder="' + escapeAttr(cfgSecretPlaceholder(data.boring_token, 'boring-token')) + '" autocomplete="off">';
    html += '<button type="button" class="password-toggle" data-visible="false" data-vc-action="toggle-password">' + EYE_OPEN_SVG + '</button>';
    html += '</div>';
    html += '</div>';
    html += '</div>';

    html += '<div class="cfg-note-banner cfg-note-banner-info">' + t('config.virtual_computers.tailscale_note') + ' <a href="/config#tailscale">' + t('config.virtual_computers.open_tailscale_settings') + '</a></div>';
    html += '<div class="field-group">';
    html += '<button class="btn-save dc-test-btn" data-vc-action="check-status" id="vc-status-btn">' + t('config.virtual_computers.status_button') + '</button>';
    html += '<button class="btn-save dc-test-btn" data-vc-action="preflight" id="vc-preflight-btn">' + t('config.virtual_computers.preflight_button') + '</button>';
    html += '<button class="btn-save dc-test-btn" data-vc-action="install" id="vc-install-btn">' + t('config.virtual_computers.install_button') + '</button>';
    html += cfgActionResult.html('vc-cfg-result');
    html += '<div class="field-help" id="vc-setup-hint" hidden>' + t('config.virtual_computers.setup_running_hint') + '</div>';
    html += '</div></div>';

    document.getElementById('content').innerHTML = html;
    vcCfgWireActions(document.getElementById('content'));
    attachChangeListeners();
    if (isLocalHost) void vcCfgRefreshSudoPasswordStatus();
    void vcCfgResumeSetupWatch();
}

function vcCfgOnModeChange(el) {
    const value = el && el.value ? el.value : 'ssh_host';
    const data = vcCfgEnsureData();
    data.control_plane.mode = value;
    setNestedValue(configData, 'virtual_computers.control_plane.mode', value);
    if (window.AuraConfigState) {
        window.AuraConfigState.set('virtual_computers.control_plane.mode', value);
    }
    renderVirtualComputersSection(null);
    setDirty(window.AuraConfigState ? window.AuraConfigState.isDirty() : true);
}

function vcCfgToggleRow(labelKey, helpKey, enabled, path, action) {
    const helpText = t(helpKey);
    const labelID = 'vc-toggle-label-' + String(path).replace(/[^a-zA-Z0-9_-]/g, '-');
    let html = '<div class="field-group">';
    html += '<div class="field-label" id="' + labelID + '">' + t(labelKey) + '</div>';
    if (helpText) html += '<div class="field-help">' + helpText + '</div>';
    html += '<div class="toggle-wrap">';
    html += '<div class="toggle ' + (enabled ? 'on' : '') + '" role="switch" tabindex="0" aria-checked="' + (enabled ? 'true' : 'false') + '" aria-labelledby="' + labelID + '" data-path="' + escapeAttr(path) + '" data-vc-action="' + escapeAttr(action || 'toggle') + '"></div>';
    html += '<span class="toggle-label">' + t(enabled ? 'config.toggle.active' : 'config.toggle.inactive') + '</span>';
    html += '</div>';
    html += '</div>';
    return html;
}

function vcCfgField(labelKey, helpKey, inputHtml) {
    const helpText = t(helpKey);
    let html = '<div class="field-group">';
    html += '<div class="field-label">' + t(labelKey) + '</div>';
    if (helpText) html += '<div class="field-help">' + helpText + '</div>';
    html += inputHtml;
    html += '</div>';
    return html;
}

function vcCfgToggleEnabled(el) {
    const isOn = el && el.classList ? el.classList.contains('on') : false;
    const nextEnabled = !isOn;
    // Flip the clicked switch first: state sync still reads it, so a stale one reverts the draft.
    if (el && el.classList) {
        el.classList.toggle('on', nextEnabled);
        el.setAttribute('aria-checked', String(nextEnabled));
    }
    const data = vcCfgEnsureData();
    data.enabled = nextEnabled;
    setNestedValue(configData, 'virtual_computers.enabled', data.enabled);
    if (window.AuraConfigState) {
        window.AuraConfigState.set('virtual_computers.enabled', nextEnabled);
    }
    renderVirtualComputersSection(null);
    setDirty(window.AuraConfigState ? window.AuraConfigState.isDirty() : true);
}

// Setup status check: asks the running service (setup status of the saved configuration).
function vcCfgCheckStatus() {
    return cfgActionResult(document.getElementById('vc-status-btn'), () => fetch('/api/virtual-computers/setup/status'), {
        target: 'vc-cfg-result',
        pending: t('config.virtual_computers.status_loading'),
        success: outcome => vcCfgStatusSummary(outcome.body),
        warning: outcome => vcCfgStatusSummary(outcome.body),
        failure: t('config.virtual_computers.status_error'),
        interpret: outcome => {
            if (outcome.state !== 'success') return {};
            const body = outcome.body || {};
            const hasWarning = body.enabled !== true || body.configured !== true ||
                !(body.control_plane_status && body.control_plane_status.healthy) ||
                (body.capabilities && body.capabilities.agent_control && body.workspace_ready !== true);
            return hasWarning ? { state: 'warning' } : {};
        },
        onSuccess: outcome => vcCfgSetSudoPasswordStatus(outcome.body && outcome.body.sudo_password_stored === true)
    });
}

function vcCfgStatusSummary(body) {
    body = body || {};
    const readiness = value => t(value === true ? 'config.virtual_computers.status_ready' : 'config.virtual_computers.status_not_ready');
    const lines = [t('config.virtual_computers.status_checked_at') + ': ' + new Date().toISOString()];
    lines.push(t('config.virtual_computers.enabled_label') + ': ' + readiness(body.enabled === true));
    lines.push(t('config.virtual_computers.status_configured') + ': ' + readiness(body.configured === true));
    lines.push(t('config.virtual_computers.control_plane_title') + ': ' + readiness(body.control_plane_status && body.control_plane_status.healthy));
    if (body.capabilities && body.capabilities.agent_control) {
        // This verifies the control-plane protocol and installed assets, not a live guest session.
        lines.push(t('config.virtual_computers.status_workspace_compatibility') + ': ' + readiness(body.workspace_ready));
        lines.push(t('config.virtual_computers.status_guest_probe_unavailable'));
    } else {
        lines.push(t('config.virtual_computers.status_workspace_compatibility') + ': ' + t('config.virtual_computers.status_disabled'));
    }
    const setup = body.setup || {};
    if (setup.finished_at) {
        const state = setup.last_state === 'failed' ? t('config.virtual_computers.setup_finished_failed') :
            setup.last_state === 'unhealthy' ? t('config.virtual_computers.setup_finished_unhealthy') :
                setup.last_state === 'installed' ? t('config.virtual_computers.setup_finished_installed') :
                    t('config.virtual_computers.status_not_ready');
        lines.push(t('config.virtual_computers.status_last_setup') + ': ' + state + ' ' + setup.finished_at);
    }
    return lines.join(' · ');
}

function vcCfgPreflightSummary(body) {
    body = body || {};
    const result = body.result || {};
    const checks = result.checks || {};
    const lines = [t('config.virtual_computers.preflight_button') + ': ' + t(result.supported ? 'config.virtual_computers.status_ready' : 'config.virtual_computers.status_not_ready'),
        t('config.virtual_computers.status_checked_at') + ': ' + new Date().toISOString()];
    const hostOS = body.host_os || checks.HOST_OS;
    const arch = body.arch || checks.ARCH;
    if (hostOS) lines.push(t('config.virtual_computers.preflight_host_os') + ': ' + String(hostOS));
    if (arch) lines.push(t('config.virtual_computers.preflight_architecture') + ': ' + String(arch));
    const readiness = (value, inverted) => {
        if (value !== '0' && value !== '1') return '';
        return t((value === '1') !== inverted ? 'config.virtual_computers.status_ready' : 'config.virtual_computers.status_not_ready');
    };
    for (const [key, label, inverted] of [
        ['HAS_KVM', 'preflight_kvm', false],
        ['RUNNING_IN_DOCKER', 'preflight_container', true],
        ['HAS_SYSTEMD', 'preflight_systemd', false],
        ['HAS_SUDO_OR_ROOT', 'preflight_privilege', false]
    ]) {
        const value = readiness(checks[key], inverted);
        if (value) lines.push(t('config.virtual_computers.' + label) + ': ' + value);
    }
    return lines.join(' · ');
}

function vcCfgSetSudoPasswordStatus(stored, messageKey, state) {
    _vcSudoPasswordStored = stored === true;
    const statusEl = document.getElementById('vc-sudo-password-status');
    if (!statusEl) return;
    const bannerState = state === 'danger' ? 'error' : (_vcSudoPasswordStored ? 'connected' : 'unconfigured');
    cfgStatusBanner(statusEl, bannerState, {
        label: t(messageKey || (_vcSudoPasswordStored ? 'config.virtual_computers.sudo_password_stored' : 'config.virtual_computers.sudo_password_missing'))
    });
}

// The banner never hangs on "checking": a slow or failing answer turns it into unknown/error with a retry.
function vcCfgRefreshSudoPasswordStatus() {
    const requestGeneration = ++_vcSudoPasswordStatusGeneration;
    const statusEl = document.getElementById('vc-sudo-password-status');
    if (!statusEl) return Promise.resolve(null);
    return cfgStatusBanner.check(statusEl, () => fetch('/api/virtual-computers/setup/status'), body => {
        if (body && body.error) return { state: 'error', label: t('config.virtual_computers.status_error'), detail: String(body.error) };
        // A save since the request started has the newer truth.
        const stored = requestGeneration !== _vcSudoPasswordStatusGeneration ? _vcSudoPasswordStored === true : body && body.sudo_password_stored === true;
        if (requestGeneration === _vcSudoPasswordStatusGeneration) _vcSudoPasswordStored = stored;
        return {
            state: stored ? 'connected' : 'unconfigured',
            label: t(stored ? 'config.virtual_computers.sudo_password_stored' : 'config.virtual_computers.sudo_password_missing')
        };
    }, { retry: () => vcCfgRefreshSudoPasswordStatus() });
}

// The sudo password is a pure vault key (shared with execute_sudo), so it keeps its own button.
function vcCfgSaveSudoPassword() {
    const input = document.getElementById('vc-sudo-password-input');
    const value = input ? input.value : '';
    if (!value) {
        vcCfgSetSudoPasswordStatus(
            _vcSudoPasswordStored,
            _vcSudoPasswordStored ? 'config.virtual_computers.sudo_password_stored' : 'config.virtual_computers.sudo_password_missing',
            _vcSudoPasswordStored ? 'success' : 'danger'
        );
        return;
    }
    ++_vcSudoPasswordStatusGeneration;
    return cfgActionResult(document.getElementById('vc-sudo-save-btn'), () => fetch('/api/vault/secrets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'sudo_password', value })
    }), {
        target: 'vc-sudo-save-result',
        success: t('config.virtual_computers.sudo_password_saved'),
        failure: t('config.virtual_computers.sudo_password_save_failed'),
        clearAfter: 4000,
        onSuccess: () => {
            if (input) input.value = '';
            vcCfgSetSudoPasswordStatus(true, 'config.virtual_computers.sudo_password_saved', 'success');
        },
        onError: () => vcCfgSetSudoPasswordStatus(_vcSudoPasswordStored, _vcSudoPasswordStored ? undefined : 'config.virtual_computers.sudo_password_save_failed', _vcSudoPasswordStored ? undefined : 'danger')
    });
}

async function vcCfgPreflight() {
    await vcCfgPostSetup('/api/virtual-computers/setup/preflight', 'vc-preflight-btn');
}

async function vcCfgInstall() {
    const localStart = Date.now();
    const outcome = await vcCfgPostSetup('/api/virtual-computers/setup/install', 'vc-install-btn', true);
    // No HTTP response (dropped connection, closed laptop, proxy timeout): the install keeps running
    // on the server, so watch its status instead of reporting a failure.
    if (outcome && outcome.network) vcCfgStartSetupWatch(null, localStart);
    else if (outcome && !outcome.skipped) { vcCfgStopSetupWatch(); vcCfgSetupButtons(false); }
}

// ---- Install / Repair watch --------------------------------------------------------------
// The run is detached from the HTTP request on the server. After a dropped request or a page
// reload the page follows GET setup/status (setup.running) until the run has finished.
let _vcSetupWatch = null; // {startedAt (ms), localStart (ms), tick, poll, polling}

function vcCfgSetupElapsedSeconds(watch) {
    return Math.max(0, Math.floor((Date.now() - watch.startedAt) / 1000));
}

function vcCfgSetupButtons(disabled) {
    const btn = document.getElementById('vc-install-btn');
    if (btn) btn.disabled = disabled;
    const hint = document.getElementById('vc-setup-hint');
    if (hint) hint.hidden = !disabled;
}

function vcCfgStopSetupWatch() {
    if (!_vcSetupWatch) return;
    if (_vcSetupWatch.tick !== null) window.clearInterval(_vcSetupWatch.tick);
    if (_vcSetupWatch.poll !== null) window.clearInterval(_vcSetupWatch.poll);
    _vcSetupWatch = null;
}

function vcCfgDrawSetupWatch() {
    const watch = _vcSetupWatch;
    if (!watch) return;
    if (!document.getElementById('vc-install-btn')) { vcCfgStopSetupWatch(); return; }
    vcCfgSetupButtons(true);
    cfgActionResult.show('vc-cfg-result', 'pending', t('config.virtual_computers.setup_running', { seconds: vcCfgSetupElapsedSeconds(watch) }));
}

function vcCfgStartSetupWatch(setup, localStart) {
    const parsed = setup && setup.started_at ? Date.parse(setup.started_at) : NaN;
    const startedAt = Number.isFinite(parsed) ? parsed : (localStart || Date.now());
    if (_vcSetupWatch) {
        _vcSetupWatch.startedAt = startedAt;
    } else {
        _vcSetupWatch = { startedAt: startedAt, localStart: localStart || 0, tick: null, poll: null, polling: false };
        _vcSetupWatch.tick = window.setInterval(vcCfgDrawSetupWatch, 1000);
        _vcSetupWatch.poll = window.setInterval(() => { void vcCfgPollSetup(); }, 5000);
    }
    vcCfgDrawSetupWatch();
}

async function vcCfgFetchSetupStatus() {
    try {
        const response = await fetch('/api/virtual-computers/setup/status');
        if (!response.ok) return null;
        return await response.json();
    } catch (_) {
        return null;
    }
}

function vcCfgShowSetupFinished(setup) {
    let message = String(setup.last_message || '').trim();
    const state = String(setup.last_state || '');
    let kind = 'warning';
    let label = t('config.virtual_computers.status_not_ready');
    if (state === 'installed') { kind = 'success'; label = t('config.virtual_computers.setup_finished_installed'); }
    else if (state === 'failed') { kind = 'error'; label = t('config.virtual_computers.setup_finished_failed'); }
    else if (state === 'unhealthy') { label = t('config.virtual_computers.setup_finished_unhealthy'); }
    else message = '';
    cfgActionResult.show('vc-cfg-result', kind, message ? label + ' ' + message : label);
}

async function vcCfgPollSetup() {
    const watch = _vcSetupWatch;
    if (!watch || watch.polling) return;
    if (!document.getElementById('vc-install-btn')) { vcCfgStopSetupWatch(); return; }
    watch.polling = true;
    const body = await vcCfgFetchSetupStatus();
    watch.polling = false;
    if (_vcSetupWatch !== watch) return;
    const setup = body && body.setup;
    if (!setup || setup.running) {
        if (setup && setup.started_at) watch.startedAt = Date.parse(setup.started_at) || watch.startedAt;
        return;
    }
    vcCfgStopSetupWatch();
    vcCfgSetupButtons(false);
    const finished = Date.parse(setup.finished_at || '');
    // After a dropped request, an older finished run is not the answer to the click.
    if (watch.localStart && !(Number.isFinite(finished) && finished >= watch.localStart - 60000)) {
        cfgActionResult.show('vc-cfg-result', 'error', t('config.virtual_computers.status_error') + ' ' + t('config.common.network_error'));
        return;
    }
    vcCfgShowSetupFinished(setup);
}

// On (re)load: a run that is still active on the server is picked up again.
async function vcCfgResumeSetupWatch() {
    if (_vcSetupWatch) { vcCfgDrawSetupWatch(); return; }
    const body = await vcCfgFetchSetupStatus();
    if (!body || !body.setup || body.setup.running !== true) return;
    if (!document.getElementById('vc-install-btn')) return;
    vcCfgStartSetupWatch(body.setup, 0);
}

function vcCfgToggleAgentTasks(el) {
    toggleBool(el);
    const enabled = Boolean(el && el.classList && el.classList.contains('on'));
    setNestedValue(configData, 'virtual_computers.allow_agent_tasks', enabled);
    renderVirtualComputersSection(null);
    setDirty(window.AuraConfigState ? window.AuraConfigState.isDirty() : true);
}

function vcCfgWireActions(root) {
    if (!root || _vcActionsRoot === root) return;
    _vcActionsRoot = root;
    root.addEventListener('click', function(event) {
        const target = event.target && event.target.closest ? event.target.closest('[data-vc-action]') : null;
        if (!target || !root.contains(target) || target.disabled) return;
        const action = target.dataset.vcAction;
        if (action === 'toggle') toggleBool(target);
        else if (action === 'toggle-enabled') vcCfgToggleEnabled(target);
        else if (action === 'toggle-agent-control') vcCfgToggleAgentControl(target);
        else if (action === 'toggle-agent-tasks') vcCfgToggleAgentTasks(target);
        else if (action === 'toggle-password') togglePassword(target);
        else if (action === 'save-sudo-password') void vcCfgSaveSudoPassword();
        else if (action === 'test-storage') void vcCfgTestStorage();
        else if (action === 'check-status') void vcCfgCheckStatus();
        else if (action === 'preflight') void vcCfgPreflight();
        else if (action === 'install') void vcCfgInstall();
    });
    root.addEventListener('change', function(event) {
        const target = event.target && event.target.closest ? event.target.closest('[data-vc-change]') : null;
        if (!target || !root.contains(target)) return;
        if (target.dataset.vcChange === 'mode') vcCfgOnModeChange(target);
        else if (target.dataset.vcChange === 'storage-mode') vcCfgOnStorageModeChange(target);
    });
}

function vcCfgToggleAgentControl(el) {
	toggleBool(el);
	const enabled = Boolean(el && el.classList && el.classList.contains('on'));
	setNestedValue(configData, 'virtual_computers.agent_control.enabled', enabled);
	renderVirtualComputersSection(null);
	setDirty(window.AuraConfigState ? window.AuraConfigState.isDirty() : true);
}

function vcCfgOnStorageModeChange(el) {
	const mode = el && el.value === 'external_s3' ? 'external_s3' : 'managed_garage';
	setNestedValue(configData, 'virtual_computers.storage.mode', mode);
	renderVirtualComputersSection(null);
	setDirty(window.AuraConfigState ? window.AuraConfigState.isDirty() : true);
	const lock = document.getElementById('vc-storage-test-lock');
	if (lock) {
		lock.textContent = t('config.virtual_computers.storage_switch_hint');
	}
}

// The test sends the form values (draft): endpoint, bucket and keys as typed. The server
// refuses to reuse the saved keys for a changed endpoint.
function vcCfgTestStorage() {
	return cfgActionResult(document.getElementById('vc-storage-test-btn'), () => fetch('/api/virtual-computers/storage/test', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ draft: cfgDraftPatch(['virtual_computers']) })
	}), {
		target: 'vc-storage-test-result',
		success: t('config.virtual_computers.storage_test_ok'),
		failure: t('config.virtual_computers.storage_test_failed')
	});
}

function vcCfgPostSetup(url, buttonID, showElapsed) {
    const btn = document.getElementById(buttonID);
    return cfgActionResult(btn, async () => {
        let elapsedTimer = null;
        if (showElapsed) {
            const startedAt = Date.now();
            const updateElapsed = () => {
                const seconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
                cfgActionResult.show('vc-cfg-result', 'pending', t('config.virtual_computers.install_button') + '… ' + seconds + 's');
            };
            updateElapsed();
            elapsedTimer = window.setInterval(updateElapsed, 1000);
        }
        try {
            return await fetch(url, { method: 'POST' });
        } finally {
            if (elapsedTimer !== null) window.clearInterval(elapsedTimer);
        }
    }, {
        target: 'vc-cfg-result',
        pending: t('config.virtual_computers.status_loading'),
        warning: outcome => buttonID === 'vc-preflight-btn' ? vcCfgPreflightSummary(outcome.body) : '',
        failure: t('config.virtual_computers.status_error'),
        reasonText: body => body && (body.error || (body.setup && body.setup.message) || body.message) || '',
        interpret: outcome => {
            const body = outcome.body || {};
            // preflight answers supported/unsupported, install installed/unhealthy (HTTP 200 for all four).
            if (outcome.httpStatus >= 400) return {};
            if (body.status === 'unhealthy') return { state: 'error' };
            const warnings = body.warnings || (body.result && body.result.warnings) || (body.setup && body.setup.preflight && body.setup.preflight.warnings) || [];
            const message = buttonID === 'vc-preflight-btn' ? vcCfgPreflightSummary(body) : (body.message || t('config.virtual_computers.status_ok'));
            // unsupported: the check itself ran, the host just cannot run it -> warning (not a failed request) with the reason.
            if (body.status === 'unsupported') {
                const issues = (body.result && body.result.issues) || [];
                return { state: 'warning', reason: (issues.length ? issues : [body.message]).concat(warnings).filter(Boolean).join('; ') };
            }
            if (body.status === 'supported' || body.status === 'installed') {
                if (!warnings.length) return { state: 'success', reason: '' };
                return { state: 'warning', reason: warnings.join('; ') };
            }
            return {};
        },
        success: outcome => buttonID === 'vc-preflight-btn' ? vcCfgPreflightSummary(outcome.body) : ((outcome.body && outcome.body.message) || t('config.virtual_computers.status_ok'))
    });
}
