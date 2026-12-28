// cfg/mcp_server.js — Built-in MCP Server section module

async function renderMCPServerSection(section) {
    const cfg = configData.mcp_server || {};
    const enabled = cfg.enabled === true;
    const vscodeBridge = cfg.vscode_debug_bridge === true;
    const requireAuth = cfg.require_auth === true;
    const effectiveEnabled = enabled || vscodeBridge;
    const effectiveRequireAuth = requireAuth || vscodeBridge;
    const allowedTools = Array.isArray(cfg.allowed_tools) ? cfg.allowed_tools : [];
    const effectiveAllowedTools = allowedTools;

    let html = `<div class="cfg-section active">
        <div class="section-header">${section.label}</div>
        <div class="section-desc">${section.desc}</div>`;

    // Info banner
    html += `<div class="wh-notice mcp-srv-notice-info">
        <span>${cfgIcon('link')}</span>
        <div><small>${t('config.mcp_server.info')}</small></div>
    </div>`;

    // General settings card
    html += `<div class="field-group">
        <div class="field-group-title">${cfgIcon('settings')} ${t('config.mcp_server.general_title')}</div>
        <div class="field-group-desc">${t('config.mcp_server.general_desc')}</div>`;

    // Enabled toggle
    html += `<div class="mcp-srv-toggle-row">
        <div class="mcp-srv-toggle-copy">
            <span class="mcp-srv-toggle-label" id="mcp-srv-enabled-label">${t('config.mcp_server.enabled_label')}</span>
            <div class="field-help" id="mcp-srv-enabled-help">${t('config.mcp_server.enabled_help')}</div>
        </div>
        <div class="toggle ${effectiveEnabled ? 'on' : ''}${vscodeBridge ? ' cfg-toggle-disabled' : ''}" data-path="mcp_server.enabled" aria-labelledby="mcp-srv-enabled-label" aria-describedby="mcp-srv-enabled-help"${vscodeBridge ? ' aria-disabled="true" data-disabled="true" tabindex="-1"' : ''} onclick="toggleBool(this)"></div>
    </div>`;
    if (vscodeBridge) {
        html += `<div class="field-help mcp-srv-forced-note">${cfgIcon('lock')} ${escapeHtml(t('config.mcp_server.forced_by_bridge'))}</div>`;
    }

    html += `<div class="mcp-srv-toggle-row">
        <div class="mcp-srv-toggle-copy">
            <span class="mcp-srv-toggle-label" id="mcp-srv-bridge-label">${t('config.mcp_server.vscode_bridge')}</span>
            <div class="field-help" id="mcp-srv-bridge-help">${t('config.mcp_server.vscode_bridge_desc')}</div>
            <div class="field-help">${escapeHtml(t('config.mcp_server.bridge_forces_note'))}</div>
        </div>
        <div class="toggle ${vscodeBridge ? 'on' : ''}" data-path="mcp_server.vscode_debug_bridge" aria-labelledby="mcp-srv-bridge-label" aria-describedby="mcp-srv-bridge-help" onclick="mcpToggleVSCodeBridge(this)"></div>
    </div>`;

    if (vscodeBridge) {
        html += `<div class="wh-notice mcp-srv-notice-info">
            <span>${cfgIcon('flask')}</span>
            <div>
                <small>${t('config.mcp_server.vscode_bridge_notice')}</small>
            </div>
        </div>`;
    }

    if (!effectiveEnabled) {
        html += `<div class="wh-notice">
            <span>${cfgIcon('plug')}</span>
            <div>
                <strong>${t('config.mcp_server.disabled_notice')}</strong><br>
                <small>${t('config.mcp_server.disabled_desc')}</small>
            </div>
        </div>`;
    }

    // Require Auth toggle
    html += `<div class="mcp-srv-toggle-row">
        <div class="mcp-srv-toggle-copy">
            <span class="mcp-srv-toggle-label" id="mcp-srv-auth-label">${t('config.mcp_server.require_auth')}</span>
            <div class="field-help" id="mcp-srv-auth-help">${t('config.mcp_server.require_auth_help')}</div>
        </div>
        <div class="toggle ${effectiveRequireAuth ? 'on' : ''}${vscodeBridge ? ' cfg-toggle-disabled' : ''}" data-path="mcp_server.require_auth" aria-labelledby="mcp-srv-auth-label" aria-describedby="mcp-srv-auth-help"${vscodeBridge ? ' aria-disabled="true" data-disabled="true" tabindex="-1"' : ''} onclick="toggleBool(this)"></div>
    </div>`;
    if (vscodeBridge) {
        html += `<div class="field-help mcp-srv-forced-note">${cfgIcon('lock')} ${escapeHtml(t('config.mcp_server.forced_by_bridge_auth'))}</div>`;
    }

    // Auth warning when disabled
    if (!effectiveRequireAuth) {
        html += `<div class="wh-notice mcp-srv-notice-warn">
            <span>${cfgIcon('alert')}</span>
            <div><small>${t('config.mcp_server.auth_warning')}</small></div>
        </div>`;
    }

    html += `</div>`;

    // Connection card
    if (effectiveEnabled) {
        html += `<div class="field-group">
            <div class="field-group-title">${cfgIcon('link')} ${t('config.mcp_server.connection_title')}</div>
            <div class="field-group-desc">${t('config.mcp_server.connection_desc')}</div>`;

        const proto = location.protocol;
        const host = location.host;
        const endpointUrl = proto + '//' + host + '/mcp';
        html += `<div class="mcp-srv-block">
            <label class="mcp-srv-field-label">
                <span class="mcp-srv-caption">${t('config.mcp_server.endpoint_url')}</span>
                <div class="mcp-srv-action-row">
                    <input class="field-input mcp-srv-endpoint-input" value="${escapeAttr(endpointUrl)}" readonly id="mcp-endpoint-url" aria-describedby="mcp-endpoint-url-help">
                    <button class="btn" onclick="navigator.clipboard.writeText(document.getElementById('mcp-endpoint-url').value).then(()=>{this.textContent=${cfgJsArg(t('config.mcp_server.copied'))};setTimeout(()=>{this.textContent=${cfgJsArg(t('config.mcp_server.copy_url'))}},1500)})">${t('config.mcp_server.copy_url')}</button>
                </div>
                <div class="field-help" id="mcp-endpoint-url-help">${t('config.mcp_server.endpoint_url_help')}</div>
            </label>
        </div>`;

        // Token section (only when auth enabled)
        if (effectiveRequireAuth) {
            html += `<div class="mcp-srv-block" id="mcp-token-section">
                <label class="mcp-srv-field-label">
                    <span class="mcp-srv-caption">${t('config.mcp_server.token')}</span>
                    <div class="mcp-srv-action-row">
                        <input class="field-input mcp-srv-token-input" id="mcp-token-value" value="" readonly placeholder="••••••••" aria-describedby="mcp-token-value-help">
                        <button class="btn" id="mcp-gen-token" onclick="mcpGenerateToken()">${t('config.mcp_server.generate_token')}</button>
                        <button class="btn" id="mcp-copy-token" onclick="navigator.clipboard.writeText(document.getElementById('mcp-token-value').value).then(()=>{this.textContent=${cfgJsArg(t('config.mcp_server.copied'))};setTimeout(()=>{this.textContent=${cfgJsArg(t('config.mcp_server.copy_token'))}},1500)})">${t('config.mcp_server.copy_token')}</button>
                    </div>
                    ${cfgActionResult.html('mcp-token-error')}
                    <div class="field-help" id="mcp-token-value-help">${t('config.mcp_server.token_help')}</div>
                </label>
            </div>`;
            // Load existing token
            mcpLoadToken();
        }

        if (vscodeBridge) {
            html += `<div class="mcp-srv-block">
                <label class="mcp-srv-field-label">
                    <span class="mcp-srv-caption">${t('config.mcp_server.vscode_config')}</span>
                    <div class="mcp-srv-tools-desc">${t('config.mcp_server.vscode_config_desc')}</div>
                    <div id="mcp-vscode-bridge-config" class="mcp-srv-tools-list"></div>
                </label>
            </div>`;
        }

        html += `</div>`;
    }

    // Allowed tools card
    html += `<div class="field-group">
        <div class="field-group-title">${cfgIcon('wrench')} ${t('config.mcp_server.allowed_tools')}</div>
        <div class="field-group-desc">${t('config.mcp_server.allowed_tools_desc')}</div>
        <textarea class="field-input is-hidden pw-u-hidden" id="mcp-allowed-tools-state" data-path="mcp_server.allowed_tools" data-type="json">${escapeHtml(JSON.stringify(effectiveAllowedTools))}</textarea>
        ${vscodeBridge ? `<button class="btn" id="mcp-apply-preset" onclick="mcpApplyBridgePreset(this)">${t('config.mcp_server.apply_preset')}</button>${cfgActionResult.html('mcp-preset-status')}` : ''}
        <div id="mcp-tools-list" class="mcp-srv-tools-list"></div>
    </div>`;

    html += `</div>`; // close section
    document.getElementById('content').innerHTML = html;

    // Fetch available tools from backend and render checkboxes
    mcpLoadToolList(effectiveAllowedTools);
    if (vscodeBridge) {
        mcpLoadVSCodeBridgeInfo();
    }
}

async function mcpLoadToolList(allowed) {
    const container = document.getElementById('mcp-tools-list');
    if (!container) return;
    const request = {};
    container.mcpToolListRequest = request;
    try {
        const resp = await fetch('/api/mcp-server/tools');
        if (!resp.ok) throw new Error('Failed to load tools');
        const toolNames = await resp.json();
        if (!container.isConnected || container.mcpToolListRequest !== request) return;
        const allToolNames = Array.from(new Set([...(toolNames || []), ...allowed,
            ...(configData?.mcp_server?.vscode_debug_bridge ? ['ask_aurago'] : [])]));
        if (!allToolNames || allToolNames.length === 0) {
            container.innerHTML = `<div class="wh-notice"><span>${cfgIcon('alert')}</span><div><small>${t('config.mcp_server.no_tools_warning')}</small></div></div>`;
            return;
        }
        const allowSet = new Set(allowed);
        let listHtml = '';
        for (const name of allToolNames) {
            const checked = allowSet.has(name) ? 'checked' : '';
            listHtml += `<label class="mcp-srv-tool-item">
                <input type="checkbox" data-cfg-choice class="mcp-tool-cb" value="${escapeAttr(name)}" ${checked} onchange="mcpUpdateAllowedTools()">
                <code class="mcp-srv-tool-code">${escapeAttr(name)}</code>
            </label>`;
        }
        container.innerHTML = listHtml;
        mcpSyncAllowedToolsState();
    } catch (e) {
        if (!container.isConnected || container.mcpToolListRequest !== request) return;
        container.innerHTML = '<span class="mcp-srv-error">' + t('config.mcp_server.error_loading_tools') + '</span>';
    }
}

function mcpUpdateAllowedTools() {
    const checkboxes = document.querySelectorAll('.mcp-tool-cb');
    const selected = Array.from(checkboxes).filter(cb => cb.checked).map(cb => cb.value);
    setNestedValue(configData, 'mcp_server.allowed_tools', selected);
    mcpSyncAllowedToolsState();
    setDirty(true);
}

function mcpShowToken(token) {
    const input = document.getElementById('mcp-token-value');
    if (input && token) input.value = token;
}

async function mcpGenerateToken() {
    const btn = document.getElementById('mcp-gen-token');
    const request = () => fetch('/api/mcp-server/token', { method: 'POST' });
    if (!btn) {
        // Called while the section is being rebuilt (VS Code bridge switched on): no button to report at.
        try {
            const resp = await request();
            if (resp.ok) mcpShowToken((await resp.json()).token);
        } catch (_) {}
        return { skipped: 'missing' };
    }
    return cfgActionResult(btn, request, {
        target: 'mcp-token-error',
        failure: t('config.mcp_server.token_error'),
        onSuccess: outcome => mcpShowToken(outcome.body && outcome.body.token)
    });
}

async function mcpLoadToken() {
    try {
        const resp = await fetch('/api/mcp-server/token');
        if (!resp.ok) return;
        const data = await resp.json();
        const input = document.getElementById('mcp-token-value');
        if (input && data.token) {
            input.value = data.token;
        }
    } catch (_) {}
}

function mcpToggleVSCodeBridge(toggleEl) {
    const willEnable = !toggleEl.classList.contains('on');
    toggleEl.classList.toggle('on', willEnable);
    if (toggleEl.nextElementSibling) {
        toggleEl.nextElementSibling.textContent = willEnable ? t('config.toggle.active') : t('config.toggle.inactive');
    }
    setNestedValue(configData, 'mcp_server.vscode_debug_bridge', willEnable);

    if (willEnable) {
        setNestedValue(configData, 'mcp_server.enabled', true);
        setNestedValue(configData, 'mcp_server.require_auth', true);
        const tokenInput = document.getElementById('mcp-token-value');
        if (!tokenInput || !tokenInput.value) {
            mcpGenerateToken().catch(() => {});
        }
    }

    setDirty(true);
    selectSection('mcp_server', { scrollBehavior: 'auto' });
}

function mcpSyncAllowedToolsState() {
    const hiddenInput = document.getElementById('mcp-allowed-tools-state');
    if (!hiddenInput) return;

    const checkboxes = Array.from(document.querySelectorAll('.mcp-tool-cb'));
    if (!checkboxes.length) {
        const current = Array.isArray(configData?.mcp_server?.allowed_tools) ? configData.mcp_server.allowed_tools : [];
        hiddenInput.value = JSON.stringify(current);
        return;
    }

    const selected = checkboxes.filter(cb => cb.checked).map(cb => cb.value);

    hiddenInput.value = JSON.stringify(selected);
}

function mcpApplyBridgePreset(button) {
    return cfgActionResult(button, () => fetch('/api/mcp-server/vscode-bridge'), {
        target: 'mcp-preset-status',
        success: t('config.mcp_server.preset_applied'),
        failure: t('config.mcp_server.error_loading_tools'),
        interpret: outcome => (outcome.body && Array.isArray(outcome.body.recommended_tools) ? null : { state: 'error', reason: outcome.reason || '' }),
        onSuccess: async outcome => {
            if (!button.isConnected) return;
            const current = configData.mcp_server.allowed_tools || [];
            const selected = Array.from(new Set([...current, ...outcome.body.recommended_tools]));
            setNestedValue(configData, 'mcp_server.allowed_tools', selected);
            document.getElementById('mcp-allowed-tools-state').value = JSON.stringify(selected);
            setDirty(true);
            await mcpLoadToolList(selected);
        }
    });
}

async function mcpLoadVSCodeBridgeInfo() {
    const container = document.getElementById('mcp-vscode-bridge-config');
    if (!container) return;
    try {
        const resp = await fetch('/api/mcp-server/vscode-bridge');
        if (!resp.ok) throw new Error('Failed to load VS Code bridge info');
        const data = await resp.json();
        const tools = Array.isArray(data.recommended_tools) ? data.recommended_tools : [];
        const clients = data.clients || {};
        const clientOptions = [
            { key: 'vscode', label: clients.vscode?.label || 'VS Code' },
            { key: 'cursor', label: clients.cursor?.label || 'Cursor' },
            { key: 'claude_desktop', label: clients.claude_desktop?.label || 'Claude Desktop' }
        ];
        const toolBadges = tools.map(name => `<code class="mcp-srv-tool-code">${esc(name)}</code>`).join(' ');
        const tokenHint = data.token_present
            ? ''
            : `<div class="wh-notice mcp-srv-notice-warn"><span>${cfgIcon('key')}</span><div><small>${t('config.mcp_server.vscode_token_hint')}</small></div></div>`;
        container.innerHTML = `
            ${tokenHint}
            <div class="mcp-srv-tools-desc">${t('config.mcp_server.vscode_bridge_tools')}</div>
            <div class="mcp-srv-action-row pw-u-wrap pw-u-mb-075">${toolBadges}</div>
            <div class="mcp-srv-tools-desc pw-u-mb-050" id="mcp-client-selector-label">${t('config.mcp_server.client_selector')}</div>
            <div class="mcp-srv-action-row pw-u-mb-075 pw-u-wrap" role="group" aria-labelledby="mcp-client-selector-label">
                ${clientOptions.map(client => `<button type="button" class="btn mcp-client-btn" data-client="${client.key}" aria-label="${escapeAttr(client.label)}" aria-pressed="${client.key === 'vscode' ? 'true' : 'false'}" onclick="mcpSelectClientConfig('${client.key}')">${esc(client.label)}</button>`).join('')}
            </div>
            <label class="mcp-srv-tools-desc pw-u-mb-050" for="mcp-vscode-config">${t('config.mcp_server.vscode_config')}</label>
            <textarea class="field-input mcp-srv-endpoint-input pw-u-code-textarea" id="mcp-vscode-config" readonly></textarea>
            <div class="mcp-srv-action-row pw-u-mt-075">
                <button class="btn" onclick="mcpCopyVSCodeConfig(this)">${t('config.mcp_server.copy_vscode_config')}</button>
                <button class="btn pw-u-hidden" id="mcp-client-link-btn" onclick="mcpOpenClientInstallLink()">${t('config.mcp_server.open_client_link')}</button>
            </div>`;
        window.__auragoMcpClientConfigs = clients;
        mcpSelectClientConfig('vscode');
    } catch (e) {
        container.innerHTML = `<span class="mcp-srv-error">${esc(e.message || t('config.mcp_server.error_loading_vscode_bridge'))}</span>`;
    }
}

function mcpCopyVSCodeConfig(btn) {
    const input = document.getElementById('mcp-vscode-config');
    if (!input) return;
    navigator.clipboard.writeText(input.value).then(() => {
        const original = btn.textContent;
        btn.textContent = t('config.mcp_server.copied');
        setTimeout(() => { btn.textContent = original; }, 1500);
    });
}

function mcpSelectClientConfig(clientKey) {
    const clients = window.__auragoMcpClientConfigs || {};
    const client = clients[clientKey] || {};
    const input = document.getElementById('mcp-vscode-config');
    if (input) {
        input.value = client.config || '';
    }
    document.querySelectorAll('.mcp-client-btn').forEach(el => {
        const selected = el.dataset.client === clientKey;
        el.classList.toggle('primary', selected);
        el.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
    const linkBtn = document.getElementById('mcp-client-link-btn');
    if (linkBtn) {
        const hasLink = !!client.install_link;
        linkBtn.classList.toggle('pw-u-hidden', !hasLink);
        linkBtn.dataset.href = client.install_link || '';
    }
}

function mcpOpenClientInstallLink() {
    const linkBtn = document.getElementById('mcp-client-link-btn');
    const href = linkBtn?.dataset?.href;
    if (href) {
        window.open(href, '_blank', 'noopener,noreferrer');
    }
}
