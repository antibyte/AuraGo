// AuraGo – config page logic
// Extracted from config.html

const cfgMaskedSecretFallback = '••••••••';
const CONFIG_ASSET_VERSION = (typeof window !== 'undefined' && window.AURAGO_BUILD_VERSION) ? window.AURAGO_BUILD_VERSION : 'config-dev';
const CONFIG_RECENT_KEY = 'aurago.config.recent.v1';
const CONFIG_ADVANCED_KEY = 'aurago.config.advanced.v1';
const CONFIG_RECENT_LIMIT = 6;

if (typeof window.cfgIsMaskedSecret !== 'function') {
    window.cfgIsMaskedSecret = function (value) {
        return value === cfgMaskedSecretFallback;
    };
}
if (typeof window.cfgSecretValue !== 'function') {
    window.cfgSecretValue = function (value) {
        return window.cfgIsMaskedSecret(value) ? '' : (value || '');
    };
}
if (typeof window.cfgSecretPlaceholder !== 'function') {
    window.cfgSecretPlaceholder = function (value, defaultPlaceholder = cfgMaskedSecretFallback) {
        return window.cfgIsMaskedSecret(value) ? t('config.providers.key_placeholder_existing') : defaultPlaceholder;
    };
}
if (typeof window.cfgMarkSecretStored !== 'function') {
    window.cfgMarkSecretStored = function (input, configPath) {
        if (input) {
            input.value = '';
            input.placeholder = t('config.providers.key_placeholder_existing');
        }
        if (!configPath || typeof setNestedValue !== 'function') return;
        const paths = Array.isArray(configPath) ? configPath : [configPath];
        paths.forEach(path => {
            if (!path) return;
            setNestedValue(configData, path, cfgMaskedSecretFallback);
            if (window.AuraConfigState && typeof window.AuraConfigState.markSaved === 'function') {
                window.AuraConfigState.markSaved(path, cfgMaskedSecretFallback);
            }
        });
    };
}

// Section metadata grouped by logical categories (order follows the setup path)
const SECTIONS = [
    {
        id: 'models',
        group: t('config.group.models'),
        items: [
            { key: 'providers', label: t('config.section.providers.label'), desc: t('config.section.providers.desc') },
            { key: 'llm', label: t('config.section.llm.label'), desc: t('config.section.llm.desc') },
            { key: 'llm_router', label: t('common.llm_router.title'), desc: t('config.section.llm_router.desc') },
            { key: 'fallback_llm', label: t('config.section.fallback_llm.label'), desc: t('config.section.fallback_llm.desc') },
            { key: 'local_llm', label: t('config.refresh.local_models'), desc: t('config.section.local_llm.desc') },
            { key: 'ollama', label: t('config.section.ollama.label'), desc: t('config.section.ollama.desc') },
            { key: 'embeddings', label: t('config.section.embeddings.label'), desc: t('config.section.embeddings.desc') },
            { key: 'vision', label: t('config.section.vision.label'), desc: t('config.section.vision.desc') },
            { key: 'budget', label: t('config.section.budget.label'), desc: t('config.section.budget.desc') },
            { key: 'ai_gateway', label: t('config.section.ai_gateway.label'), desc: t('config.section.ai_gateway.desc') },
            { key: 'manifest', label: t('config.section.manifest.label'), desc: t('config.section.manifest.desc') },
            { key: 'omniroute', label: t('config.section.omniroute.label'), desc: t('config.section.omniroute.desc') }
        ]
    },
    {
        id: 'behavior',
        group: t('config.group.behavior'),
        items: [
            { key: 'agent', label: t('config.section.agent.label'), desc: t('config.section.agent.desc') },
            { key: 'prompts_editor', label: t('config.section.prompts_editor.label'), desc: t('config.section.prompts_editor.desc') },
            { key: 'personality', label: t('config.section.personality.label'), desc: t('config.section.personality.desc') },
            { key: 'rules', label: t('config.section.rules.label'), desc: t('config.section.rules.desc') },
            { key: 'heartbeat', label: t('config.section.heartbeat.label'), desc: t('config.section.heartbeat.desc') },
            { key: 'co_agents', label: t('config.section.co_agents.label'), desc: t('config.section.co_agents.desc') },
            { key: 'memory_analysis', label: t('config.section.memory_analysis.label'), desc: t('config.section.memory_analysis.desc') },
            { key: 'mission_preparation', label: t('config.section.mission_preparation.label'), desc: t('config.section.mission_preparation.desc') },
            { key: 'decisions', label: t('config.decisions.title'), desc: t('config.section.decisions.desc') },
            { key: 'optimizations', label: t('config.section.optimizations.label'), desc: t('config.section.optimizations.desc') },
            { key: 'output_compression', label: t('config.section.output_compression.label'), desc: t('config.section.output_compression.desc') }
        ]
    },
    {
        id: 'speech',
        group: t('config.group.speech'),
        items: [
            { key: 'whisper', label: t('config.section.whisper.label'), desc: t('config.section.whisper.desc') },
            { key: 'tts', label: t('config.section.tts.label'), desc: t('config.section.tts.desc') },
            { key: 'speech_lab', label: t('config.section.speech_lab.label'), desc: t('config.section.speech_lab.desc') },
            { key: 'realtime_speech', label: t('config.section.realtime_speech.label'), desc: t('config.section.realtime_speech.desc') },
            { key: 'telephone_agent', label: t('config.section.telephone_agent.label'), desc: t('config.section.telephone_agent.desc') },
            { key: 'dograh', label: t('config.section.dograh.label'), desc: t('config.section.dograh.desc') },
            { key: 'sip', label: t('config.section.sip.label'), desc: t('config.section.sip.desc') },
            { key: 'telnyx', label: t('config.section.telnyx.label'), desc: t('config.section.telnyx.desc') }
        ]
    },
    {
        id: 'tools',
        group: t('config.group.tools'),
        items: [
            { key: 'tools', label: t('config.section.tools.label'), desc: t('config.section.tools.desc') },
            { key: 'info_tools', label: t('config.section.info_tools.label'), desc: t('config.section.info_tools.desc') },
            { key: 'network_tools', label: t('config.section.network_tools.label'), desc: t('config.section.network_tools.desc') },
            { key: 'brave_search', label: t('config.section.brave_search.label'), desc: t('config.section.brave_search.desc') },
            { key: 'web_scraper', label: t('config.section.web_scraper.label'), desc: t('config.section.web_scraper.desc') },
            { key: 'browser_automation', label: t('config.section.browser_automation.label'), desc: t('config.section.browser_automation.desc') },
            { key: 'local_wikipedia', label: t('config.section.local_wikipedia.label'), desc: t('config.section.local_wikipedia.desc') },
            { key: 'sandbox', label: t('config.section.sandbox.label'), desc: t('config.section.sandbox.desc') },
            { key: 'skill_manager', label: t('config.section.skill_manager.label'), desc: t('config.section.skill_manager.desc') },
            { key: 'daemon_skills', label: t('config.section.daemon_skills.label'), desc: t('config.section.daemon_skills.desc') }
        ]
    },
    {
        id: 'tool_sources',
        group: t('config.group.tool_sources'),
        items: [
            { key: 'mcp', label: t('config.section.mcp.label'), desc: t('config.section.mcp.desc') },
            { key: 'composio', label: t('config.section.composio.label'), desc: t('config.section.composio.desc') },
            { key: 'huggingface', label: t('config.section.huggingface.label'), desc: t('config.section.huggingface.desc') },
            { key: 'kaggle', label: t('config.section.kaggle.label'), desc: t('config.section.kaggle.desc') },
            { key: 'manus', label: t('config.section.manus.label'), desc: t('config.section.manus.desc') },
            { key: 'treg', label: t('config.section.treg.label'), desc: t('config.section.treg.desc') },
            { key: 'evomap', label: t('config.section.evomap.label'), desc: t('config.section.evomap.desc') },
            { key: 'yepapi', label: t('config.section.yepapi.label'), desc: t('config.section.yepapi.desc') }
        ]
    },
    {
        id: 'apps',
        group: t('config.group.apps'),
        items: [
            { key: 'virtual_desktop', label: t('config.section.virtual_desktop.label'), desc: t('config.section.virtual_desktop.desc') },
            { key: 'flows', label: t('config.section.flows.label'), desc: t('config.section.flows.desc') },
            { key: 'virtual_computers', label: t('config.section.virtual_computers.label'), desc: t('config.section.virtual_computers.desc') },
            { key: 'game_maker', label: t('config.section.game_maker.label'), desc: t('config.section.game_maker.desc') },
            { key: 'forma', label: t('config.section.forma.label'), desc: t('config.section.forma.desc') },
            { key: 'cyd_creator', label: t('config.section.cyd_creator.label'), desc: t('config.section.cyd_creator.desc') },
            { key: 'chibi_sensei', label: t('config.section.chibi_sensei.label'), desc: t('config.section.chibi_sensei.desc') },
            { key: 'detective', label: t('config.section.detective.label'), desc: t('config.section.detective.desc') },
            { key: 'newspaper', label: t('config.section.newspaper.label'), desc: t('config.section.newspaper.desc') },
            { key: 'space_agent', label: t('config.section.space_agent.label'), desc: t('config.section.space_agent.desc') },
            { key: 'homepage', label: t('config.section.homepage.label'), desc: t('config.section.homepage.desc') }
        ]
    },
    {
        id: 'media',
        group: t('config.group.media'),
        items: [
            { key: 'image_generation', label: t('config.section.image_generation.label'), desc: t('config.section.image_generation.desc') },
            { key: 'svg_generator', label: 'SVG Generator', desc: t('config.section.svg_generator.desc') },
            { key: 'music_generation', label: t('config.section.music_generation.label'), desc: t('config.section.music_generation.desc') },
            { key: 'video_generation', label: t('config.section.video_generation.label'), desc: t('config.section.video_generation.desc') },
            { key: 'media_conversion', label: t('config.section.media_conversion.label'), desc: t('config.section.media_conversion.desc') },
            { key: 'video_download', label: t('config.section.video_download.label'), desc: t('config.section.video_download.desc') },
            { key: 'document_creator', label: t('config.section.document_creator.label'), desc: t('config.section.document_creator.desc') }
        ]
    },
    {
        id: 'communication',
        group: t('config.group.communication'),
        items: [
            { key: 'telegram', label: t('config.section.telegram.label'), desc: t('config.section.telegram.desc') },
            { key: 'whatsapp', label: t('config.section.whatsapp.label'), desc: t('config.section.whatsapp.desc') },
            { key: 'discord', label: t('config.section.discord.label'), desc: t('config.section.discord.desc') },
            { key: 'rocketchat', label: t('config.section.rocketchat.label'), desc: t('config.section.rocketchat.desc') },
            { key: 'email', label: t('config.section.email.label'), desc: t('config.section.email.desc') },
            { key: 'agentmail', label: t('config.section.agentmail.label'), desc: t('config.section.agentmail.desc') },
            { key: 'notifications', label: t('config.section.notifications.label'), desc: t('config.section.notifications.desc') },
            { key: 'webhooks', label: t('config.section.webhooks.label'), desc: t('config.section.webhooks.desc') }
        ]
    },
    {
        id: 'productivity',
        group: t('config.group.productivity'),
        items: [
            { key: 'github', label: t('config.section.github.label'), desc: t('config.section.github.desc') },
            { key: 'google_workspace', label: t('config.section.google_workspace.label'), desc: t('config.section.google_workspace.desc') },
            { key: 'gog', label: t('config.section.gog.label'), desc: t('config.section.gog.desc') },
            { key: 'paperless_ngx', label: t('config.section.paperless_ngx.label'), desc: t('config.section.paperless_ngx.desc') },
            { key: 'obsidian', label: t('config.section.obsidian.label'), desc: t('config.section.obsidian.desc') }
        ]
    },
    {
        id: 'storage',
        group: t('config.group.storage'),
        items: [
            { key: 's3', label: t('config.section.s3.label'), desc: t('config.section.s3.desc') },
            { key: 'webdav', label: t('config.section.webdav.label'), desc: t('config.section.webdav.desc') },
            { key: 'koofr', label: t('config.section.koofr.label'), desc: t('config.section.koofr.desc') },
            { key: 'onedrive', label: t('config.section.onedrive.label'), desc: t('config.section.onedrive.desc') },
            { key: 'netlify', label: t('config.section.netlify.label'), desc: t('config.section.netlify.desc') },
            { key: 'vercel', label: t('config.section.vercel.label'), desc: t('config.section.vercel.desc') },
            { key: 'here_now', label: t('config.section.here_now.label'), desc: t('config.section.here_now.desc') },
            { key: 'cloudflare_tunnel', label: t('config.section.cloudflare_tunnel.label'), desc: t('config.section.cloudflare_tunnel.desc') }
        ]
    },
    {
        id: 'smart_home',
        group: t('config.group.smart_home'),
        items: [
            { key: 'home_assistant', label: t('config.section.home_assistant.label'), desc: t('config.section.home_assistant.desc') },
            { key: 'mqtt', label: t('config.section.mqtt.label'), desc: t('config.section.mqtt.desc') },
            { key: 'cyd', label: t('config.section.cyd.label'), desc: t('config.section.cyd.desc') },
            { key: 'chromecast', label: t('config.section.chromecast.label'), desc: t('config.section.chromecast.desc') },
            { key: 'bluetooth', label: t('config.section.bluetooth.label'), desc: t('config.section.bluetooth.desc') },
            { key: 'meshcore', label: t('config.section.meshcore.label'), desc: t('config.section.meshcore.desc') },
            { key: 'three_d_printers', label: t('config.section.three_d_printers.label'), desc: t('config.section.three_d_printers.desc') },
            { key: 'go2rtc', label: t('config.section.go2rtc.label'), desc: t('config.section.go2rtc.desc') },
            { key: 'frigate', label: t('config.section.frigate.label'), desc: t('config.section.frigate.desc') },
            { key: 'ruview', label: t('config.section.ruview.label'), desc: t('config.section.ruview.desc') }
        ]
    },
    {
        id: 'infrastructure',
        group: t('config.group.infrastructure'),
        items: [
            { key: 'docker', label: t('config.section.docker.label'), desc: t('config.section.docker.desc') },
            { key: 'devices', label: t('config.section.devices.label'), desc: t('config.section.devices.desc') },
            { key: 'proxmox', label: t('config.section.proxmox.label'), desc: t('config.section.proxmox.desc') },
            { key: 'truenas', label: t('config.section.truenas.label'), desc: t('config.section.truenas.desc') },
            { key: 'tailscale', label: t('config.section.tailscale.label'), desc: t('config.section.tailscale.desc') },
            { key: 'fritzbox', label: t('config.section.fritzbox.label'), desc: t('config.section.fritzbox.desc') },
            { key: 'adguard', label: t('config.section.adguard.label'), desc: t('config.section.adguard.desc') },
            { key: 'uptime_kuma', label: t('config.section.uptime_kuma.label'), desc: t('config.section.uptime_kuma.desc') },
            { key: 'grafana', label: t('config.section.grafana.label'), desc: t('config.section.grafana.desc') },
            { key: 'jellyfin', label: t('config.section.jellyfin.label'), desc: t('config.section.jellyfin.desc') },
            { key: 'meshcentral', label: t('config.section.meshcentral.label'), desc: t('config.section.meshcentral.desc') },
            { key: 'ansible', label: t('config.section.ansible.label'), desc: t('config.section.ansible.desc') },
            { key: 'remote_control', label: t('config.section.remote_control.label'), desc: t('config.section.remote_control.desc') },
            { key: 'ldap', label: t('config.section.ldap.label'), desc: t('config.section.ldap.desc') },
            { key: 'sql_connections', label: t('config.section.sql_connections.label'), desc: t('config.section.sql_connections.desc') }
        ]
    },
    {
        id: 'security',
        group: t('config.group.security'),
        items: [
            { key: 'web_config', label: t('config.section.web_config.label'), desc: t('config.section.web_config.desc') },
            { key: 'security_proxy', label: t('config.section.security_proxy.label'), desc: t('config.section.security_proxy.desc') },
            { key: 'firewall', label: t('config.section.firewall.label'), desc: t('config.section.firewall.desc') },
            { key: 'guardian', label: t('config.section.guardian.label'), desc: t('config.section.guardian.desc') },
            { key: 'llm_guardian', label: t('config.section.llm_guardian.label'), desc: t('config.section.llm_guardian.desc') },
            { key: 'virustotal', label: t('config.section.virustotal.label'), desc: t('config.section.virustotal.desc') },
            { key: 'mcp_server', label: t('config.section.mcp_server.label'), desc: t('config.section.mcp_server.desc') },
            { key: 'a2a', label: t('config.section.a2a.label'), desc: t('config.section.a2a.desc') }
        ]
    },
    {
        id: 'system',
        group: t('config.group.system'),
        items: [
            { key: 'server', label: t('config.section.server.label'), desc: t('config.section.server.desc') },
            { key: 'directories', label: t('config.section.directories.label'), desc: t('config.section.directories.desc') },
            { key: 'sqlite', label: t('config.section.sqlite.label'), desc: t('config.section.sqlite.desc') },
            { key: 'logging', label: t('config.section.logging.label'), desc: t('config.section.logging.desc') },
            { key: 'maintenance', label: t('config.section.maintenance.label'), desc: t('config.section.maintenance.desc') },
            { key: 'indexing', label: t('config.section.indexing.label'), desc: t('config.section.indexing.desc') },
            { key: 'network_shares', label: t('config.section.network_shares.label'), desc: t('config.section.network_shares.desc') },
            { key: 'backup_restore', label: t('config.section.backup_restore.label'), desc: t('config.section.backup_restore.desc') },
            { key: 'updates', label: t('config.section.updates.label'), desc: t('config.section.updates.desc') }
        ]
    },
    {
        id: 'danger',
        group: t('config.group.danger'),
        dangerGroup: true,
        items: [
            { key: 'danger_zone', label: t('config.section.danger_zone.label'), desc: t('config.section.danger_zone.desc') }
        ]
    }
];

const lang = (typeof SYSTEM_LANG === 'string' && SYSTEM_LANG.trim())
    ? SYSTEM_LANG.trim().toLowerCase().split('-')[0]
    : 'en';
let configData = {};
// helpTexts built from I18N — no separate fetch needed
const helpTexts = new Proxy({}, {
    get(_, key) {
        const txt = I18N['help.' + key];
        const meta = I18N_META['help.' + key];
        if (!txt && !meta) return undefined;
        const obj = {};
        if (txt) obj[lang] = txt;
        if (meta) Object.assign(obj, meta);
        if (txt && !obj.en) obj.en = txt;
        return obj;
    }
});
let schema = [];
let effectiveToolPolicy = null;
let configMigrationNotices = [];

// Response diagnostics never enter the editable draft or a later save payload.
function consumeConfigResponse(data) {
    effectiveToolPolicy = data._effective_tool_policy || null;
    configMigrationNotices = Array.isArray(data._config_migrations) ? data._config_migrations : [];
    if (window.AuraConfigSectionState) window.AuraConfigSectionState.noteServerBoot(data._server_started_at);
    delete data._effective_tool_policy;
    delete data._config_migrations;
    delete data._server_started_at;
    return data;
}

let activeSection = readConfigHash().key || localStorage.getItem('aurago-cfg-section') || 'overview';
let isDirty = false;
let configSaveInFlight = false;
let restartInFlight = false;
let initialSnapshot = '';
let suppressDirtyTracking = false;
let userEditedSinceSnapshot = false;
let configEditIntentUntil = 0;
let dirtyBaselineRefreshTimers = [];
let configEditIntentTrackingInstalled = false;
// Vault state from /api/vault/status: 'present' | 'absent' | 'unknown' (status unreadable).
// vaultExists is the legacy boolean alias read by cfg/secrets.js (true only for 'present').
let vaultState = 'unknown';
let vaultExists = false;
const CONFIG_EDIT_INTENT_WINDOW_MS = 2000;
const DIRTY_BASELINE_REFRESH_DELAY_MS = 160;
const DIRTY_BASELINE_SETTLE_DELAYS_MS = [120, 600, 1600, 3600, 8000];
const SENSITIVE_KEYS = ['api_key', 'bot_token', 'password', 'app_password', 'access_token', 'token', 'user_key', 'app_token', 'secret', 'master_key'];


function applyConfigDensity(value, persist = false) {
    const workspace = window.AuraPrecisionWorkspace;
    if (!workspace) return document.body.dataset.density || 'comfortable';
    workspace.init();
    if (persist) return workspace.setDensity(value);
    return workspace.getDensity();
}

applyConfigDensity();

function hasVisibleSection(key) {
    if (key === 'overview') return true;
    return SECTIONS.some(group => group.items.some(item => item.key === key));
}

function handleConfigRedirectResponse(resp) {
    if (!resp) return false;
    const redirectedTo = resp.redirected ? (resp.url || '') : '';
    if (redirectedTo.includes('/setup')) {
        window.location.replace('/setup');
        return true;
    }
    if (redirectedTo.includes('/auth/login')) {
        const next = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.replace('/auth/login?redirect=' + next);
        return true;
    }
    return false;
}

function setVaultState(next) {
    vaultState = next === 'present' || next === 'absent' ? next : 'unknown';
    vaultExists = vaultState === 'present';
}

async function readVaultStatus(resp) {
    try {
        if (!resp || !resp.ok) throw new Error('HTTP ' + (resp ? resp.status : 0));
        const data = await resp.json();
        if (!data || typeof data.exists !== 'boolean') throw new Error('invalid vault status');
        setVaultState(data.exists ? 'present' : 'absent');
    } catch (_) {
        setVaultState('unknown');
    }
}

async function refreshVaultStatus() {
    try {
        const resp = await fetch('/api/vault/status');
        if (handleConfigRedirectResponse(resp)) return null;
        await readVaultStatus(resp);
    } catch (_) {
        setVaultState('unknown');
    }
    return vaultState !== 'unknown';
}

// Provider management state (loaded from /api/providers)
let providersCache = [];
let providersDiagnostics = null;
let providersRevision = '';
let providersSaving = false;
let providersConflict = false;
let providersLoaded = false;
let providersLoadError = '';
let providersLoadRedirected = false;

async function loadProviders() {
    providersLoadRedirected = false;
    try {
        const provResp = await fetch('/api/providers');
        if (handleConfigRedirectResponse(provResp)) {
            providersLoadRedirected = true;
            return false;
        }
        if (!provResp.ok) {
            const message = await provResp.text();
            throw new Error(message || t('config.common.error'));
        }
        providersCache = await provResp.json();
        providersRevision = provResp.headers.get('ETag') || '';
        providersConflict = false;
        providersLoaded = true;
        providersLoadError = '';
        providersDiagnostics = null;
        try { const status = await fetch('/api/providers/status'); if (status.ok) providersDiagnostics = await status.json(); } catch (_) { /* status remains unknown */ }
        return true;
    } catch (e) {
        providersLoadError = e && e.message ? e.message : String(e);
        if (!providersLoaded) providersCache = [];
        return false;
    }
}

// Personality profiles cache (loaded from /api/personalities). A failed load keeps
// personalitiesLoaded false so dropdowns preserve the saved value (cfgChoiceOptionsHTML).
let personalitiesCache = [];
let personalitiesLoaded = false;
let personalitiesLoadError = '';

async function loadConfigPersonalities() {
    try {
        const persResp = await fetch('/api/personalities');
        if (handleConfigRedirectResponse(persResp)) return null;
        if (!persResp.ok) throw new Error('HTTP ' + persResp.status);
        const data = await persResp.json();
        personalitiesCache = Array.isArray(data && data.personalities) ? data.personalities : [];
        personalitiesLoaded = true;
        personalitiesLoadError = '';
        return true;
    } catch (e) {
        personalitiesLoadError = e && e.message ? e.message : String(e);
        if (!personalitiesLoaded) personalitiesCache = [];
        return false;
    }
}

// Runtime environment detection (loaded from /api/runtime). runtimeLoaded stays false until one
// successful response; while unknown, runtime-gated sections stay locked with a retry banner.
let runtimeData = { runtime: {}, features: {} };
let runtimeLoaded = false;

async function loadRuntimeData() {
    try {
        const rtResp = await fetch('/api/runtime');
        if (handleConfigRedirectResponse(rtResp)) return null;
        if (!rtResp.ok) throw new Error('HTTP ' + rtResp.status);
        const data = await rtResp.json();
        const next = Object.assign({ runtime: {}, features: {} }, data || {});
        if (!next.runtime || typeof next.runtime !== 'object') next.runtime = {};
        if (!next.features || typeof next.features !== 'object') next.features = {};
        runtimeData = next;
        runtimeLoaded = true;
        return true;
    } catch (_) {
        return false;
    }
}

function runtimeStatusKnown() {
    return runtimeLoaded;
}
const SECTION_FEATURE_MAP = { docker: 'docker', invasion_control: 'invasion_local', updates: 'updates' };
const NON_BLOCKING_UNAVAILABLE_SECTIONS = new Set(['docker']);

// Init
async function init() {
    try {
        const [cfgResp, schemaResp, vaultResp] = await Promise.all([
            fetch('/api/config'),
            fetch('/api/config/schema'),
            fetch('/api/vault/status')
        ]);
        if (handleConfigRedirectResponse(cfgResp) || handleConfigRedirectResponse(schemaResp) || handleConfigRedirectResponse(vaultResp)) {
            return;
        }
        configData = consumeConfigResponse(await cfgResp.json());
        if (window.AuraConfigState) {
            window.AuraConfigState.init(configData);
            window.AuraConfigState.bind(document);
            installConfigInlineValidation();
            window.AuraConfigState.subscribe(state => setDirty(state.dirty));
        }
        schema = await schemaResp.json();
        if (window.AuraConfigState) window.AuraConfigState.setRules(configValidationRules());
        await readVaultStatus(vaultResp);
        // Load providers (best-effort – endpoint only exists when web_config is enabled)
        await loadProviders();
        if (providersLoadRedirected) return;
        // Load personality profiles; a failure keeps saved values (see cfgChoiceOptionsHTML).
        if (await loadConfigPersonalities() === null) return;
        // Load runtime environment capabilities (Docker mode, socket, broadcast, etc.)
        if (await loadRuntimeData() === null) return;
    } catch (e) {
        document.getElementById('content').innerHTML = '<div class="cfg-error-state cfg-error-state-lg">❌ ' + escapeHtml(t('config.loading_error')) + '<br><small>' + escapeHtml(e && e.message ? e.message : String(e)) + '</small></div>';
        return;
    }
    if (!hasVisibleSection(activeSection)) {
        activeSection = 'overview';
        localStorage.setItem('aurago-cfg-section', activeSection);
    }
    installConfigEditIntentTracking();
    installConfigChoiceRetry();
    installConfigStatusRetry();
    if (window.AuraConfigSectionState) window.AuraConfigSectionState.setSections(SECTIONS.flatMap(group => group.items.map(item => item.key)));
    buildSidebar();
    await selectSection(activeSection, { scrollBehavior: 'auto', history: 'replace', focusPath: readConfigHash().field });
    resetDirtySnapshot();
    // A restart marker from an earlier save ends once the server has started again.
    if (window.AuraConfigSectionState) {
        window.AuraConfigSectionState.clearRestartIfRestarted().then(cleared => { if (cleared) updateSidebarStates(); }).catch(() => {});
    }
}

/* ── Sidebar drawer (mobile) ── */
const cfgHamburger = document.getElementById('cfg-hamburger');
const sidebarEl = document.getElementById('sidebar');
const sidebarBackdrop = document.getElementById('sidebar-backdrop');

function openSidebar() {
    sidebarEl.classList.add('open');
    sidebarBackdrop.classList.add('open');
    cfgHamburger.setAttribute('aria-expanded', 'true');
    sidebarEl.inert = false;
    document.getElementById('sidebarSearchInput')?.focus();
}

// Same breakpoint as the dashboard drawer; keep in sync with config-workspace.css.
const CONFIG_DRAWER_QUERY = '(max-width: 899px)';

function closeSidebar() {
    sidebarEl.classList.remove('open');
    sidebarBackdrop.classList.remove('open');
    cfgHamburger.setAttribute('aria-expanded', 'false');
    sidebarEl.inert = window.matchMedia(CONFIG_DRAWER_QUERY).matches;
    if (sidebarEl.contains(document.activeElement)) cfgHamburger.focus();
}

cfgHamburger.addEventListener('click', () => {
    if (sidebarEl.classList.contains('open')) {
        closeSidebar();
    } else {
        openSidebar();
    }
});

sidebarBackdrop.addEventListener('click', closeSidebar);
const configDrawerMedia = window.matchMedia(CONFIG_DRAWER_QUERY);
configDrawerMedia.addEventListener('change', () => {
    if (!configDrawerMedia.matches) {
        sidebarEl.classList.remove('open');
        sidebarBackdrop.classList.remove('open');
        cfgHamburger.setAttribute('aria-expanded', 'false');
    }
    sidebarEl.inert = configDrawerMedia.matches && !sidebarEl.classList.contains('open');
});
sidebarEl.inert = configDrawerMedia.matches;
sidebarEl.addEventListener('keydown', event => {
    if (!configDrawerMedia.matches || !sidebarEl.classList.contains('open')) return;
    if (event.key === 'Escape') { event.preventDefault(); closeSidebar(); }
    if (event.key !== 'Tab') return;
    const controls = [...sidebarEl.querySelectorAll('input, button:not(:disabled)')].filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
});

// ── Group collapse state (persisted in localStorage, keyed by the stable group id) ──
const COLLAPSED_GROUPS_KEY = 'aurago-cfg-groups-collapsed';
const ONLY_ACTIVE_KEY = 'aurago-cfg-only-active';

// The id of a group; a group without one is addressed by its position.
function sectionGroupId(group, index) {
    return group.id || 'group-' + index;
}

function loadCollapsedGroups() {
    const allGroups = SECTIONS.map(sectionGroupId);
    try {
        const raw = localStorage.getItem(COLLAPSED_GROUPS_KEY);
        if (raw !== null) {
            const stored = JSON.parse(raw);
            // Values from before the ids held translated group names: start over.
            if (Array.isArray(stored) && stored.every(id => allGroups.includes(id))) return new Set(stored);
        }
        // First visit: collapse ALL groups by default
        return new Set(allGroups);
    } catch (_) {
        return new Set(allGroups);
    }
}

function saveCollapsedGroups() {
    localStorage.setItem(COLLAPSED_GROUPS_KEY, JSON.stringify([...collapsedGroups]));
}

const collapsedGroups = loadCollapsedGroups();
let sidebarSearchQuery = '';
let sidebarSearchSnapshot = null;
let sidebarSearchFocusedIndex = -1;
let sidebarSearchDebounceTimer = null;

function scrollActiveSidebarItemIntoView(behavior = 'smooth', delay = 0) {
    const scrollFn = () => {
        const activeItem = document.querySelector('.sidebar-item.active');
        if (!activeItem) return;
        activeItem.scrollIntoView({
            block: 'nearest',
            inline: 'nearest',
            behavior
        });
    };
    if (delay > 0) {
        setTimeout(scrollFn, delay);
        return;
    }
    requestAnimationFrame(scrollFn);
}

const CONFIG_SIDEBAR_ICON_GRID = Object.freeze({ columns: 11, rows: 12, cell: 128 });
const CONFIG_SIDEBAR_ICON_SLOTS = Object.freeze({
    overview: 0,
    agent: 1,
    heartbeat: 2,
    optimizations: 3,
    providers: 4,
    manifest: 5,
    omniroute: 6,
    dograh: 7,
    llm: 8,
    llm_router: 117,
    fallback_llm: 9,
    embeddings: 10,
    budget: 11,
    memory_analysis: 12,
    co_agents: 13,
    prompts_editor: 14,
    rules: 15,
    personality: 16,
    vision: 17,
    output_compression: 18,
    server: 19,
    directories: 20,
    sqlite: 21,
    sql_connections: 22,
    web_config: 23,
    logging: 24,
    maintenance: 25,
    backup_restore: 26,
    updates: 27,
    indexing: 28,
    firewall: 29,
    tools: 30,
    web_scraper: 31,
    browser_automation: 32,
    space_agent: 33,
    virtual_desktop: 34,
    game_maker: 108,
    forma: 130,
    svg_generator: 131,
    cyd_creator: 123,
    chibi_sensei: 129,
    detective: 115,
    newspaper: 116,
    flows: 119,
    virtual_computers: 35,
    sandbox: 36,
    info_tools: 37,
    network_tools: 38,
    brave_search: 39,
    local_wikipedia: 120,
    skill_manager: 40,
    daemon_skills: 41,
    mission_preparation: 42,
    whisper: 43,
    tts: 44,
    image_generation: 45,
    music_generation: 46,
    video_generation: 47,
    media_conversion: 48,
    video_download: 49,
    document_creator: 50,
    docker: 51,
    s3: 52,
    webdav: 53,
    koofr: 54,
    netlify: 55,
    here_now: 112,
    treg: 118,
    vercel: 56,
    cloudflare_tunnel: 57,
    homepage: 58,
    telegram: 59,
    whatsapp: 128,
    discord: 60,
    rocketchat: 61,
    telnyx: 62,
    email: 63,
    agentmail: 64,
    webhooks: 65,
    notifications: 66,
    github: 67,
    google_workspace: 68,
    paperless_ngx: 69,
    obsidian: 70,
    yepapi: 71,
    home_assistant: 72,
    mqtt: 73,
    cyd: 113,
    chromecast: 74,
    bluetooth: 104,
    meshcore: 114,
    network_shares: 105,
    sip: 107,
    telephone_agent: 109,
    local_llm: 110,
    decisions: 124,
    onedrive: 125,
    devices: 126,
    speech_lab: 111,
    adguard: 75,
    fritzbox: 76,
    ldap: 77,
    truenas: 78,
    uptime_kuma: 79,
    jellyfin: 80,
    tailscale: 81,
    proxmox: 82,
    frigate: 83,
    go2rtc: 106,
    three_d_printers: 84,
    remote_control: 85,
    grafana: 86,
    meshcentral: 87,
    ansible: 88,
    security_proxy: 89,
    guardian: 90,
    llm_guardian: 91,
    virustotal: 92,
    ai_gateway: 93,
    composio: 94,
    huggingface: 95,
    kaggle: 127,
    evomap: 96,
    mcp: 97,
    mcp_server: 98,
    a2a: 99,
    ollama: 100,
    danger_zone: 101,
    manus: 102,
    realtime_speech: 103,
    gog: 121,
    ruview: 122,
});

const CONFIG_SIDEBAR_ICON_SYMBOL_PREFIX = 'config-sidebar-icon-';
const CONFIG_SIDEBAR_ICON_SYMBOLS = Object.freeze({
    forma: '<path d="M64 17 102 39v50l-38 22-38-22V39z" fill="#27b6a9" opacity=".2"/><path d="M64 17 102 39v50l-38 22-38-22V39zm-38 22 38 22 38-22M64 61v50" fill="none" stroke="#27b6a9" stroke-width="6" stroke-linejoin="round"/>',
    svg_generator: '<rect x="22" y="24" width="84" height="80" rx="9" fill="#35c7d3" opacity=".16"/><rect x="22" y="24" width="84" height="80" rx="9" fill="none" stroke="#35c7d3" stroke-width="6"/><path d="M37 87C51 87 49 41 78 41H91" fill="none" stroke="#f0b54a" stroke-width="6" stroke-linecap="round"/><circle cx="37" cy="87" r="6" fill="#ef6f78"/><circle cx="91" cy="41" r="6" fill="#ef6f78"/>',
    kaggle: "<rect x=\"30\" y=\"22\" width=\"68\" height=\"84\" rx=\"8\" fill=\"none\" stroke=\"#35c7d3\" stroke-width=\"6\"/><path d=\"M44 22v84M58 46v38M80 46 58 65 80 84\" fill=\"none\" stroke=\"#6fca8f\" stroke-width=\"6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>",
    whatsapp: '<path d="M64 24a38 38 0 0 0-33 57l-6 21 22-6a38 38 0 1 0 17-72z" fill="#25d366" opacity=".22"/><path d="M64 24a38 38 0 0 0-33 57l-6 21 22-6a38 38 0 1 0 17-72z" fill="none" stroke="#25d366" stroke-width="6" stroke-linejoin="round"/><path d="M50 46c-3 11 9 28 24 33l6-7-9-6-4 4c-5-2-10-7-12-12l4-4-6-9z" fill="#25d366"/>',
    decisions: "<path d=\"M64 17 86 39 64 61 42 39z\" fill=\"#35c7d3\" opacity=\".25\"/><path d=\"M64 17 86 39 64 61 42 39zM64 61v14M32 94V75h64v19\" fill=\"none\" stroke=\"#35c7d3\" stroke-width=\"6\" stroke-linejoin=\"round\"/><rect x=\"20\" y=\"91\" width=\"24\" height=\"22\" rx=\"5\" fill=\"#6fca8f\"/><rect x=\"84\" y=\"91\" width=\"24\" height=\"22\" rx=\"5\" fill=\"#7da3c8\"/>",
    onedrive: '<path d="M42 86h43a19 19 0 0 0 2-38 28 28 0 0 0-53 9 15 15 0 0 0 8 29z" fill="#4f8ee8" opacity=".22"/><path d="M42 86h43a19 19 0 0 0 2-38 28 28 0 0 0-53 9 15 15 0 0 0 8 29z" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="6" stroke="#4f8ee8"/><path d="M64 78V58m-8 8 8-8 8 8" fill="none" stroke="#35c7d3" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
    devices: '<rect x="26" y="32" width="76" height="52" rx="8" fill="#7da3c8" opacity=".22"/><rect x="26" y="32" width="76" height="52" rx="8" fill="none" stroke="#7da3c8" stroke-width="6"/><path d="M50 100h28M64 84v16" fill="none" stroke="#7da3c8" stroke-width="6" stroke-linecap="round"/><circle cx="64" cy="58" r="7" fill="#35c7d3"/>',
    treg: '<rect x="27" y="25" width="74" height="78" rx="10" fill="none" stroke="#35c7d3" stroke-width="6"/><path d="M43 46h42M43 64h42M43 82h26" fill="none" stroke="#7da3c8" stroke-width="6" stroke-linecap="round"/>',
    gog: '<rect x="22" y="28" width="52" height="40" rx="8" fill="#4285f4" opacity=".2"/><rect x="40" y="46" width="52" height="40" rx="8" fill="#34a853" opacity=".25"/><path d="M22 28h52v40H22zM40 46h52v40H40z" fill="none" stroke="#4285f4" stroke-width="6" stroke-linejoin="round"/><circle cx="66" cy="66" r="7" fill="#f6cf58"/>',
    ruview: '<path d="M28 78a36 36 0 0 1 72 0M40 78a24 24 0 0 1 48 0M52 78a12 12 0 0 1 24 0" fill="none" stroke="#35c7d3" stroke-width="6" stroke-linecap="round"/><circle cx="64" cy="78" r="6" fill="#6fca8f"/><path d="M64 84v16M52 92l12-8 12 8" fill="none" stroke="#7da3c8" stroke-width="6" stroke-linecap="round"/>',
    llm_router: '<path d="M32 64h25V34h32M57 64h32M57 64v30h32" fill="none" stroke="#35c7d3" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><rect x="18" y="51" width="26" height="26" rx="6" fill="#7da3c8"/><circle cx="94" cy="34" r="11" fill="#6fca8f"/><circle cx="94" cy="64" r="11" fill="#35c7d3"/><circle cx="94" cy="94" r="11" fill="#4f8ee8"/>',
    local_wikipedia: '<path d="M24 36c14-7 28-7 40 3v60c-12-9-26-9-40-3z" fill="#7da3c8" opacity=".2"/><path d="M104 36c-14-7-28-7-40 3v60c12-9 26-9 40-3z" fill="#35c7d3" opacity=".2"/><path d="M24 36c14-7 28-7 40 3 12-10 26-10 40-3v60c-14-6-28-6-40 3-12-9-26-9-40-3zM64 39v60" fill="none" stroke="#7da3c8" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M33 54l5 18 5-13 5 13 5-18" fill="none" stroke="#35c7d3" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
    flows: '<rect x="16" y="26" width="34" height="24" rx="6" fill="#7da3c8"/><rect x="16" y="78" width="34" height="24" rx="6" fill="#6fca8f"/><rect x="78" y="52" width="34" height="24" rx="6" fill="#35c7d3"/><path d="M50 38c18 0 12 26 28 26M50 90c18 0 12-26 28-26" fill="none" stroke="#4f8ee8" stroke-width="6" stroke-linecap="round"/>',
    detective: "<circle cx=\"54\" cy=\"52\" r=\"27\" fill=\"#35c7d3\" opacity=\".15\"/><circle cx=\"54\" cy=\"52\" r=\"27\" fill=\"none\" stroke=\"#35c7d3\" stroke-width=\"7\"/><path d=\"M74 73 103 102\" stroke=\"#7da3c8\" stroke-width=\"10\" stroke-linecap=\"round\"/>",
    newspaper: '<rect x="24" y="26" width="80" height="76" rx="5" fill="#35c7d3" opacity=".16"/><path d="M32 38h64M32 52h64M32 66h29M32 78h29M70 66h26v24H70zM32 90h29" fill="none" stroke="#35c7d3" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
    meshcore: "<path d=\"M34 90 64 32 94 90Z\" fill=\"none\" stroke=\"#35c7d3\" stroke-width=\"6\" stroke-linejoin=\"round\"/><circle cx=\"64\" cy=\"32\" r=\"12\" fill=\"#6fca8f\"/><circle cx=\"34\" cy=\"90\" r=\"12\" fill=\"#35c7d3\"/><circle cx=\"94\" cy=\"90\" r=\"12\" fill=\"#4f8ee8\"/>",
    overview: "<g fill=\"#7da3c8\"><rect x=\"28\" y=\"28\" width=\"28\" height=\"28\" rx=\"7\"/><rect x=\"72\" y=\"28\" width=\"28\" height=\"28\" rx=\"7\" opacity=\".72\"/><rect x=\"28\" y=\"72\" width=\"28\" height=\"28\" rx=\"7\" opacity=\".72\"/><rect x=\"72\" y=\"72\" width=\"28\" height=\"28\" rx=\"7\"/></g><path d=\"M43 43h42M43 85h42\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/>",
    agent: "<circle cx=\"64\" cy=\"64\" r=\"23\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/><path d=\"M64 23v13M64 92v13M23 64h13M92 64h13M35 35l9 9M84 84l9 9M93 35l-9 9M44 84l-9 9\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><circle cx=\"64\" cy=\"64\" r=\"8\" fill=\"#35c7d3\"/><text x=\"64\" y=\"64\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"18\" font-weight=\"800\" fill=\"#7da3c8\">A</text>",
    heartbeat: "<path d=\"M30 67c-11-15 8-34 24-19l10 10 10-10c16-15 35 4 24 19-7 11-21 22-34 34-13-12-27-23-34-34z\" fill=\"#ef6f78\" opacity=\".2\"/><path d=\"M26 68h19l8-18 15 36 9-18h25\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/>",
    optimizations: "<path d=\"M51 86 42 98l18-5 26-26c9-9 13-24 9-37-13-4-28 0-37 9L32 65l-5 18 12-9z\" fill=\"#4f8ee8\" opacity=\".2\"/><path d=\"M39 74 58 39c9-9 24-13 37-9 4 13 0 28-9 37L51 86M45 88l-10 10M76 43l9 9\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4f8ee8\"/><circle cx=\"76\" cy=\"52\" r=\"8\" fill=\"#35c7d3\"/>",
    providers: "<path d=\"M48 29v24M80 29v24M42 53h44v15c0 12-10 22-22 22S42 80 42 68zM64 90v14\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#27b6a9\"/><path d=\"M48 68h32\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/>",
    realtime_speech: "<path d=\"M24 64h12m8-18v36m10-52v68m10-48v28m10-44v60m10-72v84m10-50v36m8-18h12\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><circle cx=\"64\" cy=\"64\" r=\"38\" fill=\"none\" stroke=\"#7da3c8\" stroke-width=\"4\" opacity=\".3\"/>",
    speech_lab: "<rect x=\"51\" y=\"24\" width=\"26\" height=\"46\" rx=\"13\" fill=\"#35c7d3\" opacity=\".2\"/><path d=\"M51 47v10a13 13 0 0 0 26 0V47M37 56a27 27 0 0 0 54 0M64 83v21M50 104h28\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><path d=\"M26 42v28M35 50v12M93 50v12M102 42v28\" fill=\"none\" stroke-linecap=\"round\" stroke-width=\"5\" stroke=\"#9b7cf0\"/>",
    manifest: "<g fill=\"#7b8ff0\"><rect x=\"28\" y=\"28\" width=\"26\" height=\"26\" rx=\"6\"/><rect x=\"59\" y=\"28\" width=\"41\" height=\"26\" rx=\"6\" opacity=\".75\"/><rect x=\"28\" y=\"59\" width=\"41\" height=\"41\" rx=\"6\" opacity=\".75\"/><rect x=\"74\" y=\"59\" width=\"26\" height=\"41\" rx=\"6\"/></g><path d=\"M41 41h.1M87 87h.1\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/>",
    omniroute: "<circle cx=\"36\" cy=\"39\" r=\"10\" fill=\"#35c7d3\"/><circle cx=\"92\" cy=\"89\" r=\"10\" fill=\"#7b8ff0\"/><path d=\"M46 39h15c15 0 17 20 2 20H51c-17 0-20 30 8 30h23\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/>",
    dograh: "<path d=\"M31 40h24l13 24-13 24H31L18 64zM73 30h24l13 24-13 24H73L60 54z\" fill=\"#9b7cf0\" opacity=\".2\"/><path d=\"M43 64h36M70 50l14 14-14 14\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><text x=\"64\" y=\"65\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"19\" font-weight=\"800\" fill=\"#9b7cf0\">D</text>",
    llm: "<path d=\"M48 35c-13 2-19 15-13 27-9 7-7 24 7 29 6 12 22 10 26 0 8 9 25 3 25-11 12-7 10-25-1-30 2-14-14-25-26-17-5-6-13-7-18 2z\" fill=\"#9b7cf0\" opacity=\".18\"/><path d=\"M52 42c-9 5-10 17-2 24M74 39c8 6 9 18 0 25M48 84c8 5 18 2 22-6M73 78c7 6 17 6 23-1\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#9b7cf0\"/><circle cx=\"64\" cy=\"64\" r=\"7\" fill=\"#35c7d3\"/>",
    local_llm: "<rect x=\"28\" y=\"30\" width=\"72\" height=\"68\" rx=\"14\" fill=\"#9b7cf0\" opacity=\".18\"/><path d=\"M28 52h72M44 30V20M64 30V20M84 30V20M44 108V98M64 108V98M84 108V98M28 48H18M28 66H18M28 84H18M110 48h-10M110 66h-10M110 84h-10\" fill=\"none\" stroke-linecap=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/><path d=\"M45 75c6-13 32-13 38 0M52 58h.1M76 58h.1\" fill=\"none\" stroke-linecap=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/>",
    fallback_llm: "<path d=\"M91 51A30 30 0 0 0 37 43L27 53M37 43v21M37 77a30 30 0 0 0 54 8l10-10M91 85V64\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4f8ee8\"/><circle cx=\"64\" cy=\"64\" r=\"8\" fill=\"#35c7d3\"/>",
    embeddings: "<circle cx=\"37\" cy=\"43\" r=\"10\" fill=\"#35c7d3\"/><circle cx=\"91\" cy=\"43\" r=\"10\" fill=\"#7da3c8\"/><circle cx=\"64\" cy=\"90\" r=\"10\" fill=\"#35c7d3\"/><path d=\"M47 43h34M42 52l17 29M86 52 69 81\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#9eb3c9\"/>",
    budget: "<rect x=\"27\" y=\"42\" width=\"74\" height=\"48\" rx=\"12\" fill=\"#6fca8f\" opacity=\".24\"/><path d=\"M29 45h67c6 0 10 4 10 10v29H29c-5 0-9-4-9-9V54c0-5 4-9 9-9z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#6fca8f\"/><circle cx=\"88\" cy=\"66\" r=\"6\" fill=\"#f6cf58\"/>",
    memory_analysis: "<path d=\"M43 28c42 22 42 50 0 72M85 28c-42 22-42 50 0 72M48 44h32M44 64h40M48 84h32\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#9b7cf0\"/><circle cx=\"64\" cy=\"64\" r=\"6\" fill=\"#35c7d3\"/>",
    co_agents: "<rect x=\"35\" y=\"42\" width=\"58\" height=\"46\" rx=\"13\" fill=\"#7da3c8\" opacity=\".22\"/><path d=\"M64 42V27M47 57h.1M81 57h.1M50 75h28\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/><rect x=\"35\" y=\"42\" width=\"58\" height=\"46\" rx=\"13\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/><circle cx=\"64\" cy=\"27\" r=\"5\" fill=\"#35c7d3\"/>",
    prompts_editor: "<path d=\"M35 44c18-10 40-10 58 0v22c0 19-12 34-29 39-17-5-29-20-29-39z\" fill=\"#9b7cf0\" opacity=\".2\"/><path d=\"M46 63c8-6 17-6 26 0M76 63c8-6 17-6 26 0M52 82c10 8 24 8 34 0\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#9b7cf0\"/>",
    rules: "<path d=\"M31 91 91 31l14 14-60 60z\" fill=\"#7da3c8\" opacity=\".2\"/><path d=\"M31 91 91 31l14 14-60 60zM57 79l-8-8M69 67l-8-8M81 55l-8-8\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/>",
    personality: "<path d=\"M43 28c42 22 42 50 0 72M85 28c-42 22-42 50 0 72M48 44h32M44 64h40M48 84h32\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#9b7cf0\"/><circle cx=\"64\" cy=\"64\" r=\"6\" fill=\"#ef6f78\"/><text x=\"64\" y=\"64\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"17\" font-weight=\"800\" fill=\"#ef6f78\">P</text>",
    vision: "<path d=\"M24 64s15-27 40-27 40 27 40 27-15 27-40 27-40-27-40-27z\" fill=\"#35c7d3\" opacity=\".18\"/><path d=\"M24 64s15-27 40-27 40 27 40 27-15 27-40 27-40-27-40-27z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><circle cx=\"64\" cy=\"64\" r=\"13\" fill=\"#4f8ee8\"/>",
    output_compression: "<path d=\"M31 42h26V28M97 86H71v14M57 28 31 54M71 100l26-26M86 42h-18M60 86H42\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/>",
    server: "<rect x=\"31\" y=\"28\" width=\"66\" height=\"72\" rx=\"10\" fill=\"#7da3c8\" opacity=\".16\"/><path d=\"M31 38h66M31 64h66M31 90h66M45 51h.1M45 77h.1\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/><path d=\"M78 51h10M78 77h10\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/>",
    directories: "<path d=\"M23 44h33l10 11h39v40c0 6-4 10-10 10H33c-6 0-10-4-10-10z\" fill=\"#f6cf58\" opacity=\".24\"/><path d=\"M23 44h33l10 11h39v40c0 6-4 10-10 10H33c-6 0-10-4-10-10z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#f6cf58\"/>",
    sqlite: "<ellipse cx=\"64\" cy=\"35\" rx=\"34\" ry=\"13\" fill=\"#4f8ee8\" opacity=\".22\"/><path d=\"M30 35v48c0 7 15 13 34 13s34-6 34-13V35M30 59c0 7 15 13 34 13s34-6 34-13M30 83c0 7 15 13 34 13s34-6 34-13\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4f8ee8\"/>",
    sql_connections: "<ellipse cx=\"42\" cy=\"43\" rx=\"21\" ry=\"9\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4f8ee8\"/><path d=\"M21 43v35c0 5 9 9 21 9s21-4 21-9V43M65 64h20M79 52l14 12-14 12\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4f8ee8\"/><text x=\"64\" y=\"98\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"20\" font-weight=\"800\" fill=\"#6fca8f\">SQL</text>",
    web_config: "<path d=\"M64 25 31 39v25c0 22 13 36 33 45 20-9 33-23 33-45V39z\" fill=\"#35c7d3\" opacity=\".2\"/><path d=\"M64 25 31 39v25c0 22 13 36 33 45 20-9 33-23 33-45V39z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/>",
    logging: "<path d=\"M38 25h35l19 19v59H38z\" fill=\"#7da3c8\" opacity=\".16\"/><path d=\"M38 25h35l19 19v59H38zM73 25v20h19M50 58h28M50 74h28M50 90h18\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/>",
    maintenance: "<path d=\"M82 28a22 22 0 0 0-25 29L27 87l14 14 30-30a22 22 0 0 0 29-25L86 60 68 42z\" fill=\"#7da3c8\" opacity=\".2\"/><path d=\"M82 28a22 22 0 0 0-25 29L27 87l14 14 30-30a22 22 0 0 0 29-25L86 60 68 42z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/>",
    backup_restore: "<path d=\"M33 26h49l13 13v63H33z\" fill=\"#4f8ee8\" opacity=\".18\"/><path d=\"M33 26h49l13 13v63H33zM48 26v29h29V26M49 82h30\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4f8ee8\"/>",
    updates: "<path d=\"M91 48A30 30 0 0 0 38 41M38 41h22M38 41v22M37 80a30 30 0 0 0 53 7M90 87H68M90 87V65\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/>",
    indexing: "<rect x=\"29\" y=\"34\" width=\"48\" height=\"58\" rx=\"8\" fill=\"#7da3c8\" opacity=\".18\"/><rect x=\"50\" y=\"27\" width=\"48\" height=\"58\" rx=\"8\" fill=\"#35c7d3\" opacity=\".22\"/><path d=\"M43 53h20M43 69h24M64 46h20M64 62h18\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/>",
    firewall: "<path d=\"M25 38h78v52H25zM25 55h78M25 72h78M44 38v17M68 38v17M56 55v17M80 55v17M44 72v18M68 72v18\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#ef6f78\"/>",
    tools: "<path d=\"M37 38h40M57 38v52M40 90h34M81 51l18-18M91 31l10 10M86 56l12 12\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/><circle cx=\"57\" cy=\"90\" r=\"10\" fill=\"#35c7d3\"/>",
    web_scraper: "<rect x=\"25\" y=\"33\" width=\"78\" height=\"62\" rx=\"10\" fill=\"#6fca8f\" opacity=\".16\"/><path d=\"M25 50h78M42 42h.1M57 42h.1M35 76h26M72 66l20 10-20 10z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#6fca8f\"/><text x=\"64\" y=\"76\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"20\" font-weight=\"800\" fill=\"#35c7d3\">W</text>",
    browser_automation: "<rect x=\"25\" y=\"33\" width=\"78\" height=\"62\" rx=\"10\" fill=\"#4f8ee8\" opacity=\".16\"/><path d=\"M25 50h78M42 42h.1M57 42h.1M35 76h26M72 66l20 10-20 10z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4f8ee8\"/>",
    space_agent: "<path d=\"M55 55 73 73M46 46l-17-8 8 17zM82 82l17 8-8-17zM57 31l40 40M31 57l40 40\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4f8ee8\"/><circle cx=\"64\" cy=\"64\" r=\"9\" fill=\"#f6cf58\"/>",
    virtual_desktop: "<rect x=\"25\" y=\"31\" width=\"78\" height=\"52\" rx=\"8\" fill=\"#7da3c8\" opacity=\".18\"/><path d=\"M25 31h78v52H25zM53 101h22M64 83v18\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/>",
    game_maker: "<path d=\"M38 45h52c10 0 16 8 18 19l4 23c2 10-10 16-17 9L82 83H46L33 96c-7 7-19 1-17-9l4-23c2-11 8-19 18-19z\" fill=\"#9b7cf0\" opacity=\".2\"/><path d=\"M38 45h52c10 0 16 8 18 19l4 23c2 10-10 16-17 9L82 83H46L33 96c-7 7-19 1-17-9l4-23c2-11 8-19 18-19zM39 59v20M29 69h20M82 63h.1M94 76h.1\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#9b7cf0\"/>",
    cyd_creator: '<rect x="22" y="30" width="84" height="64" rx="10" fill="#f0b54a" opacity=".22"/><rect x="22" y="30" width="84" height="64" rx="10" fill="none" stroke="#f0b54a" stroke-width="6" stroke-linejoin="round"/><rect x="36" y="44" width="42" height="34" rx="4" fill="none" stroke="#35c7d3" stroke-width="5" stroke-linejoin="round"/><path d="M44 56h26M44 66h14" fill="none" stroke="#35c7d3" stroke-width="5" stroke-linecap="round"/><circle cx="92" cy="46" r="4.5" fill="#ef6f78"/>',
    chibi_sensei: '<circle cx="64" cy="56" r="28" fill="#35c7d3" opacity=".2"/><circle cx="64" cy="56" r="28" fill="none" stroke="#35c7d3" stroke-width="6"/><path d="M38 48c16-8 36-8 52 0" fill="none" stroke="#ef6f78" stroke-width="6" stroke-linecap="round"/><circle cx="54" cy="60" r="4" fill="#7da3c8"/><circle cx="74" cy="60" r="4" fill="#7da3c8"/><path d="M40 104c4-12 14-18 24-18s20 6 24 18" fill="none" stroke="#6fca8f" stroke-width="6" stroke-linecap="round"/>',
    virtual_computers: "<rect x=\"24\" y=\"28\" width=\"80\" height=\"52\" rx=\"9\" fill=\"#7da3c8\" opacity=\".18\"/><path d=\"M24 28h80v52H24zM44 96h40M64 80v16M43 52l10 10-10 10M61 72h24\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/><circle cx=\"92\" cy=\"36\" r=\"10\" fill=\"#35c7d3\"/>",
    sandbox: "<path d=\"m64 25 36 20v38l-36 20-36-20V45z\" fill=\"#27b6a9\" opacity=\".2\"/><path d=\"m64 25 36 20v38l-36 20-36-20V45zM28 45l36 20 36-20M64 65v38\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#27b6a9\"/>",
    info_tools: "<circle cx=\"56\" cy=\"56\" r=\"25\" fill=\"#35c7d3\" opacity=\".18\"/><path d=\"M74 74 98 98M56 31a25 25 0 1 0 0 50 25 25 0 0 0 0-50z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/>",
    network_tools: "<path d=\"M64 87V59M42 37a32 32 0 0 1 44 0M31 25a48 48 0 0 1 66 0M53 49a16 16 0 0 1 22 0\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4f8ee8\"/><circle cx=\"64\" cy=\"91\" r=\"10\" fill=\"#35c7d3\"/>",
    brave_search: "<circle cx=\"56\" cy=\"56\" r=\"25\" fill=\"#f28b54\" opacity=\".18\"/><path d=\"M74 74 98 98M56 31a25 25 0 1 0 0 50 25 25 0 0 0 0-50z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#f28b54\"/><text x=\"64\" y=\"56\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"22\" font-weight=\"800\" fill=\"#9b7cf0\">B</text>",
    skill_manager: "<path d=\"M48 31h32v21c8-8 22-1 18 10-2 7-11 9-18 3v32H49V75c-8 8-22 1-18-10 2-7 11-9 18-3z\" fill=\"#9b7cf0\" opacity=\".22\"/><path d=\"M48 31h32v21c8-8 22-1 18 10-2 7-11 9-18 3v32H49V75c-8 8-22 1-18-10 2-7 11-9 18-3z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#9b7cf0\"/>",
    daemon_skills: "<rect x=\"27\" y=\"35\" width=\"74\" height=\"58\" rx=\"10\" fill=\"#7da3c8\" opacity=\".18\"/><path d=\"m43 55 13 10-13 10M62 78h26\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/><text x=\"64\" y=\"48\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"18\" font-weight=\"800\" fill=\"#35c7d3\">DS</text>",
    mission_preparation: "<circle cx=\"64\" cy=\"64\" r=\"38\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#ef6f78\"/><circle cx=\"64\" cy=\"64\" r=\"22\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><circle cx=\"64\" cy=\"64\" r=\"8\" fill=\"#ef6f78\"/>",
    whisper: "<rect x=\"50\" y=\"25\" width=\"28\" height=\"48\" rx=\"14\" fill=\"#35c7d3\" opacity=\".2\"/><path d=\"M50 49v10a14 14 0 0 0 28 0V49M36 57a28 28 0 0 0 56 0M64 85v19M50 104h28\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/>",
    tts: "<path d=\"M30 55h17l23-20v58L47 73H30z\" fill=\"#4f8ee8\" opacity=\".22\"/><path d=\"M30 55h17l23-20v58L47 73H30zM82 52a20 20 0 0 1 0 24M93 42a35 35 0 0 1 0 44\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4f8ee8\"/>",
    image_generation: "<path d=\"M64 27c-23 0-40 15-40 36 0 20 15 37 36 37h7c7 0 9-9 4-13-5-5-1-14 7-14h8c11 0 18-7 18-18 0-17-17-28-40-28z\" fill=\"#9b7cf0\" opacity=\".22\"/><circle cx=\"48\" cy=\"53\" r=\"5\" fill=\"#f6cf58\"/><circle cx=\"64\" cy=\"45\" r=\"5\" fill=\"#f6cf58\"/><circle cx=\"80\" cy=\"54\" r=\"5\" fill=\"#ef6f78\"/><circle cx=\"55\" cy=\"72\" r=\"5\" fill=\"#27b6a9\"/>",
    music_generation: "<path d=\"M78 30v48a12 12 0 1 1-7-11V42l27-7v36a12 12 0 1 1-7-11V30z\" fill=\"#9b7cf0\" opacity=\".24\"/><path d=\"M78 30v48M78 42l27-7v36\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#9b7cf0\"/><circle cx=\"66\" cy=\"78\" r=\"11\" fill=\"#35c7d3\"/><circle cx=\"93\" cy=\"71\" r=\"11\" fill=\"#35c7d3\"/>",
    video_generation: "<rect x=\"28\" y=\"38\" width=\"54\" height=\"48\" rx=\"8\" fill=\"#ef6f78\" opacity=\".2\"/><path d=\"M82 54 104 42v40L82 70zM28 38h54v48H28z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#ef6f78\"/>",
    media_conversion: "<rect x=\"28\" y=\"32\" width=\"72\" height=\"64\" rx=\"8\" fill=\"#7da3c8\" opacity=\".18\"/><path d=\"M44 32v64M84 32v64M28 48h16M28 80h16M84 48h16M84 80h16\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/>",
    video_download: "<rect x=\"31\" y=\"83\" width=\"66\" height=\"18\" rx=\"8\" fill=\"#4f8ee8\" opacity=\".18\"/><path d=\"M64 28v50M45 59l19 19 19-19M37 101h54\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4f8ee8\"/>",
    document_creator: "<path d=\"M38 25h35l19 19v59H38z\" fill=\"#7da3c8\" opacity=\".16\"/><path d=\"M38 25h35l19 19v59H38zM73 25v20h19M50 58h28M50 74h28M50 90h18\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/>",
    docker: "<g fill=\"#2496ed\"><rect x=\"30\" y=\"53\" width=\"14\" height=\"12\" rx=\"2\"/><rect x=\"47\" y=\"53\" width=\"14\" height=\"12\" rx=\"2\"/><rect x=\"64\" y=\"53\" width=\"14\" height=\"12\" rx=\"2\"/><rect x=\"47\" y=\"38\" width=\"14\" height=\"12\" rx=\"2\"/><rect x=\"64\" y=\"38\" width=\"14\" height=\"12\" rx=\"2\"/><rect x=\"81\" y=\"53\" width=\"14\" height=\"12\" rx=\"2\"/><path d=\"M24 69h75c-4 18-19 28-43 28-17 0-28-6-32-28z\"/></g><path d=\"M98 59c7 0 11 4 13 10-6 1-11 0-16-5\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#ffffff\"/>",
    s3: "<path d=\"M33 43c0-9 14-16 31-16s31 7 31 16L88 98c-4 5-15 8-24 8s-20-3-24-8z\" fill=\"#f28b54\" opacity=\".22\"/><path d=\"M33 43c0 9 14 16 31 16s31-7 31-16M33 43l7 55c4 5 15 8 24 8s20-3 24-8l7-55\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#f28b54\"/><text x=\"64\" y=\"76\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"20\" font-weight=\"800\" fill=\"#f6cf58\">S3</text>",
    webdav: "<path d=\"M42 86h43a19 19 0 0 0 2-38 28 28 0 0 0-53 9 15 15 0 0 0 8 29z\" fill=\"#4f8ee8\" opacity=\".22\"/><path d=\"M42 86h43a19 19 0 0 0 2-38 28 28 0 0 0-53 9 15 15 0 0 0 8 29z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4f8ee8\"/><text x=\"64\" y=\"68\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"20\" font-weight=\"800\" fill=\"#35c7d3\">W</text>",
    koofr: "<path d=\"m64 25 36 20v38l-36 20-36-20V45z\" fill=\"#2d8be8\" opacity=\".2\"/><path d=\"m64 25 36 20v38l-36 20-36-20V45zM28 45l36 20 36-20M64 65v38\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#2d8be8\"/><text x=\"64\" y=\"65\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"20\" font-weight=\"800\" fill=\"#35c7d3\">K</text>",
    netlify: "<path d=\"m64 22 18 31 34 11-34 11-18 31-18-31-34-11 34-11z\" fill=\"#00c7b7\" opacity=\".28\"/><path d=\"M64 22v84M22 64h84M46 53l36 22M82 53 46 75\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#00c7b7\"/>",
    here_now: "<rect x=\"23\" y=\"31\" width=\"82\" height=\"66\" rx=\"14\" fill=\"#84f35c\" opacity=\".2\"/><path d=\"M39 48v32M58 48v32M39 64h19M73 48l10 32 10-32\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"7\" stroke=\"#84f35c\"/>",
    vercel: "<path d=\"m64 28 42 72H22z\" fill=\"#f8fafc\"/><path d=\"m64 50 22 38H42z\" fill=\"#7da3c8\" opacity=\".5\"/>",
    cloudflare_tunnel: "<path d=\"M35 80h52c9 0 15-5 15-13 0-7-5-12-12-13-3-14-15-24-30-24-16 0-29 11-31 27-8 1-14 7-14 14 0 6 7 9 20 9z\" fill=\"#f38020\"/><path d=\"M52 91h38c9 0 17-6 19-14H70c-9 0-15 4-18 14z\" fill=\"#faae40\"/>",
    homepage: "<path d=\"M27 60 64 29l37 31v42H75V76H53v26H27z\" fill=\"#4f8ee8\" opacity=\".22\"/><path d=\"M27 60 64 29l37 31M37 57v45h16V76h22v26h16V57\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4f8ee8\"/>",
    telegram: "<circle cx=\"64\" cy=\"64\" r=\"39\" fill=\"#2aabee\"/><path d=\"M43 63 89 42 80 89 66 75 58 84 57 70z\" fill=\"#ffffff\"/><path d=\"m57 70 29-25-20 30\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#2aabee\"/>",
    discord: "<path d=\"M42 42c15-8 29-8 44 0l8 34c-8 8-16 12-25 13l-5-8-5 8c-9-1-17-5-25-13z\" fill=\"#5865f2\"/><circle cx=\"53\" cy=\"63\" r=\"5\" fill=\"#ffffff\"/><circle cx=\"75\" cy=\"63\" r=\"5\" fill=\"#ffffff\"/><path d=\"M51 77c9 5 17 5 26 0\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#ffffff\"/>",
    rocketchat: "<path d=\"M32 43h61c7 0 12 5 12 12v20c0 7-5 12-12 12H58l-21 14V87h-5c-7 0-12-5-12-12V55c0-7 5-12 12-12z\" fill=\"#f5455c\" opacity=\".9\"/><path d=\"M42 63h43M42 76h28\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#f6cf58\"/>",
    telnyx: "<path d=\"M46 28h36c6 0 10 4 10 10v52c0 6-4 10-10 10H46c-6 0-10-4-10-10V38c0-6 4-10 10-10z\" fill=\"#7b61ff\" opacity=\".2\"/><path d=\"M51 41h26M55 88h18M36 46l56 36\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7b61ff\"/>",
    email: "<rect x=\"26\" y=\"40\" width=\"76\" height=\"54\" rx=\"9\" fill=\"#7da3c8\" opacity=\".18\"/><path d=\"M26 45 64 71l38-26M26 40h76v54H26z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/>",
    agentmail: "<circle cx=\"64\" cy=\"64\" r=\"37\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><text x=\"64\" y=\"65\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"38\" font-weight=\"800\" fill=\"#4f8ee8\">@</text>",
    webhooks: "<circle cx=\"38\" cy=\"46\" r=\"12\" fill=\"#6fca8f\"/><circle cx=\"90\" cy=\"46\" r=\"12\" fill=\"#35c7d3\"/><circle cx=\"64\" cy=\"88\" r=\"12\" fill=\"#6fca8f\"/><path d=\"M50 46h28M44 57l14 21M84 57 70 78\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#9eb3c9\"/>",
    notifications: "<path d=\"M43 77V57c0-13 9-24 21-24s21 11 21 24v20l10 13H33z\" fill=\"#f6cf58\" opacity=\".25\"/><path d=\"M43 77V57c0-13 9-24 21-24s21 11 21 24v20l10 13H33zM54 98c5 7 15 7 20 0\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#f6cf58\"/>",
    github: "<circle cx=\"64\" cy=\"64\" r=\"39\" fill=\"#f8fafc\"/><path d=\"M48 91c0-8 0-13 6-16-12-2-20-10-20-23 0-6 2-11 6-15-1-4-1-9 1-14 8 0 13 4 16 6 5-1 9-1 14 0 3-2 8-6 16-6 2 5 2 10 1 14 4 4 6 9 6 15 0 13-8 21-20 23 6 3 6 8 6 16\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#111827\"/>",
    google_workspace: "<path d=\"M97 65c0 20-14 35-33 35-20 0-36-16-36-36s16-36 36-36c9 0 17 3 24 9L77 49c-4-3-8-5-13-5-11 0-20 9-20 20s9 20 20 20c9 0 15-5 17-13H64V58h32c1 2 1 5 1 7z\" fill=\"#4285f4\"/><path d=\"M31 52c4-14 17-24 33-24 9 0 17 3 24 9\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#ea4335\" /><path d=\"M31 76c5 14 17 24 33 24 15 0 27-9 32-23\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#34a853\" />",
    paperless_ngx: "<path d=\"M38 25h35l19 19v59H38z\" fill=\"#6fca8f\" opacity=\".16\"/><path d=\"M38 25h35l19 19v59H38zM73 25v20h19M50 58h28M50 74h28M50 90h18\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#6fca8f\"/><text x=\"64\" y=\"76\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"22\" font-weight=\"800\" fill=\"#7da3c8\">P</text>",
    obsidian: "<path d=\"m64 22 38 42-38 42-38-42z\" fill=\"#7c3aed\" opacity=\".24\"/><path d=\"m64 22 38 42-38 42-38-42zM26 64h76M64 22l-16 42 16 42 16-42z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7c3aed\"/>",
    yepapi: "<path d=\"m64 25 35 20v38l-35 20-35-20V45z\" fill=\"#35c7d3\" opacity=\".22\"/><path d=\"m64 25 35 20v38l-35 20-35-20V45z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><text x=\"64\" y=\"65\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"25\" font-weight=\"800\" fill=\"#4f8ee8\">Y</text>",
    home_assistant: "<circle cx=\"64\" cy=\"64\" r=\"39\" fill=\"#18bcf2\"/><path d=\"M43 70 64 46l21 24M52 65v22h24V65M64 46v41\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#ffffff\"/>",
    mqtt: "<path d=\"M64 87V59M42 37a32 32 0 0 1 44 0M31 25a48 48 0 0 1 66 0M53 49a16 16 0 0 1 22 0\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#6fca8f\"/><circle cx=\"64\" cy=\"91\" r=\"10\" fill=\"#35c7d3\"/><text x=\"64\" y=\"94\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"16\" font-weight=\"800\" fill=\"#6fca8f\">M</text>",
    cyd: "<rect x=\"28\" y=\"38\" width=\"72\" height=\"52\" rx=\"6\" fill=\"#35c7d3\" opacity=\".2\"/><path d=\"M28 38h72v52H28zM40 96h48\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><path d=\"M40 52h48M40 64h32M40 76h20\" fill=\"none\" stroke-linecap=\"round\" stroke-width=\"5\" stroke=\"#6fca8f\"/>",
    chromecast: "<rect x=\"29\" y=\"36\" width=\"70\" height=\"48\" rx=\"7\" fill=\"#4285f4\" opacity=\".2\"/><path d=\"M29 36h70v48H29zM31 95a28 28 0 0 1 28 28M31 79a44 44 0 0 1 44 44M31 106h.1\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4285f4\"/>",
    bluetooth: "<path d=\"M56 24v80l30-25-44-31 44-24-30-24v104M34 43l52 37M34 85l52-42\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4285f4\"/>",
    network_shares: "<path d=\"M29 42h58M77 31l11 11-11 11M99 86H41M51 75 40 86l11 11\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><rect x=\"23\" y=\"27\" width=\"18\" height=\"30\" rx=\"4\" fill=\"#4f8ee8\" opacity=\".28\"/><rect x=\"87\" y=\"71\" width=\"18\" height=\"30\" rx=\"4\" fill=\"#6fca8f\" opacity=\".28\"/>",
    sip: "<path d=\"M41 28h14l8 22-10 8c8 16 17 25 33 33l8-10 22 8v14c0 8-7 14-15 13-42-6-76-40-82-82-1-8 5-15 13-15z\" fill=\"#35c7d3\" opacity=\".22\"/><path d=\"M41 28h14l8 22-10 8c8 16 17 25 33 33l8-10 22 8v14c0 8-7 14-15 13-42-6-76-40-82-82-1-8 5-15 13-15z\" fill=\"none\" stroke=\"#35c7d3\" stroke-width=\"6\" stroke-linejoin=\"round\"/>",
    telephone_agent: "<path d=\"M41 28h14l8 22-10 8c8 16 17 25 33 33l8-10 22 8v14c0 8-7 14-15 13-42-6-76-40-82-82-1-8 5-15 13-15z\" fill=\"#6fca8f\" opacity=\".22\"/><path d=\"M41 28h14l8 22-10 8c8 16 17 25 33 33l8-10 22 8v14c0 8-7 14-15 13-42-6-76-40-82-82-1-8 5-15 13-15z\" fill=\"none\" stroke=\"#6fca8f\" stroke-width=\"6\" stroke-linejoin=\"round\"/>",
    adguard: "<path d=\"M64 23 32 37v27c0 22 14 36 32 43 18-7 32-21 32-43V37z\" fill=\"#67b279\"/><path d=\"m47 65 12 12 26-31\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#ffffff\"/>",
    fritzbox: "<rect x=\"27\" y=\"61\" width=\"74\" height=\"32\" rx=\"10\" fill=\"#ef6f78\" opacity=\".2\"/><path d=\"M27 61h74v32H27zM43 77h.1M59 77h.1M76 77h12M45 52a28 28 0 0 1 38 0M55 43a14 14 0 0 1 18 0\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#ef6f78\"/><text x=\"64\" y=\"77\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"16\" font-weight=\"800\" fill=\"#7da3c8\">F</text>",
    ldap: "<rect x=\"33\" y=\"26\" width=\"62\" height=\"76\" rx=\"9\" fill=\"#7da3c8\" opacity=\".18\"/><path d=\"M47 26v76M60 49h22M60 66h22M60 83h14\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/>",
    truenas: "<path d=\"m64 22 21 12v24L64 70 43 58V34z\" fill=\"#0095d5\"/><path d=\"m31 66 21 12v24L31 114 10 102V78zM97 66l21 12v24l-21 12-21-12V78z\" fill=\"#00aeef\" opacity=\".82\"/><path d=\"M43 58 31 66M85 58l12 8M52 78l12-8 12 8\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#9eb3c9\"/>",
    uptime_kuma: "<path d=\"M27 92h74M36 82l16-18 14 10 26-34\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#6fca8f\"/><circle cx=\"52\" cy=\"64\" r=\"6\" fill=\"#35c7d3\"/><circle cx=\"66\" cy=\"74\" r=\"6\" fill=\"#35c7d3\"/><circle cx=\"92\" cy=\"40\" r=\"6\" fill=\"#6fca8f\"/>",
    jellyfin: "<path d=\"m64 22 43 75H21z\" fill=\"#aa5cc3\" opacity=\".9\"/><path d=\"m64 46 22 39H42z\" fill=\"#00a4dc\"/><path d=\"m64 62 11 19H53z\" fill=\"#111827\" opacity=\".55\"/>",
    tailscale: "<g fill=\"#f8fafc\"><circle cx=\"44\" cy=\"44\" r=\"8\"/><circle cx=\"64\" cy=\"44\" r=\"8\"/><circle cx=\"84\" cy=\"44\" r=\"8\"/><circle cx=\"44\" cy=\"64\" r=\"8\"/><circle cx=\"64\" cy=\"64\" r=\"8\"/><circle cx=\"84\" cy=\"64\" r=\"8\"/><circle cx=\"44\" cy=\"84\" r=\"8\"/><circle cx=\"64\" cy=\"84\" r=\"8\"/><circle cx=\"84\" cy=\"84\" r=\"8\"/></g>",
    proxmox: "<path d=\"M28 38h30l16 26-16 26H28l16-26z\" fill=\"#e57000\"/><path d=\"M70 38h30L84 64l16 26H70L54 64z\" fill=\"#28394a\"/><path d=\"M49 45 79 83M79 45 49 83\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#f8fafc\"/>",
    frigate: "<path d=\"M31 44h18l7-10h24l7 10h10v48H31z\" fill=\"#7da3c8\" opacity=\".2\"/><path d=\"M31 44h18l7-10h24l7 10h10v48H31z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/><circle cx=\"64\" cy=\"68\" r=\"16\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/>",
    go2rtc: "<rect x=\"27\" y=\"35\" width=\"58\" height=\"58\" rx=\"12\" fill=\"#35c7d3\" opacity=\".2\"/><path d=\"M27 35h58v58H27zM85 55l18-11v40L85 73\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><circle cx=\"56\" cy=\"64\" r=\"13\" fill=\"none\" stroke-width=\"6\" stroke=\"#6fca8f\"/>",
    three_d_printers: "<path d=\"M34 35h60M64 35v25M45 60h38l10 35H35zM48 83h32\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#f28b54\"/><text x=\"64\" y=\"69\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"21\" font-weight=\"800\" fill=\"#7da3c8\">3D</text>",
    remote_control: "<path d=\"M40 27 92 77 69 81 57 103z\" fill=\"#35c7d3\" opacity=\".26\"/><path d=\"M40 27 92 77 69 81 57 103z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/>",
    grafana: "<circle cx=\"64\" cy=\"64\" r=\"29\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#f46800\"/><path d=\"M42 64h44M64 42v44\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#f6cf58\"/><text x=\"64\" y=\"64\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"16\" font-weight=\"800\" fill=\"#f6cf58\">85</text>",
    meshcentral: "<circle cx=\"37\" cy=\"64\" r=\"12\" fill=\"#4f8ee8\"/><circle cx=\"91\" cy=\"39\" r=\"12\" fill=\"#35c7d3\"/><circle cx=\"91\" cy=\"89\" r=\"12\" fill=\"#4f8ee8\"/><path d=\"M48 59 80 44M48 69l32 15\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#9eb3c9\"/>",
    ansible: "<circle cx=\"64\" cy=\"64\" r=\"39\" fill=\"#f8fafc\"/><path d=\"m64 32 25 62-25-15-25 15zM64 32v47\" fill=\"#111827\"/>",
    security_proxy: "<path d=\"M64 25 31 39v25c0 22 13 36 33 45 20-9 33-23 33-45V39z\" fill=\"#7da3c8\" opacity=\".2\"/><path d=\"M64 25 31 39v25c0 22 13 36 33 45 20-9 33-23 33-45V39z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#7da3c8\"/><text x=\"64\" y=\"66\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"23\" font-weight=\"800\" fill=\"#35c7d3\">P</text>",
    guardian: "<path d=\"M64 25 31 39v25c0 22 13 36 33 45 20-9 33-23 33-45V39z\" fill=\"#35c7d3\" opacity=\".2\"/><path d=\"M64 25 31 39v25c0 22 13 36 33 45 20-9 33-23 33-45V39z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><path d=\"m49 66 11 11 22-27\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#6fca8f\"/>",
    llm_guardian: "<path d=\"M64 25 31 39v25c0 22 13 36 33 45 20-9 33-23 33-45V39z\" fill=\"#9b7cf0\" opacity=\".2\"/><path d=\"M64 25 31 39v25c0 22 13 36 33 45 20-9 33-23 33-45V39z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#9b7cf0\"/><rect x=\"48\" y=\"53\" width=\"32\" height=\"24\" rx=\"8\" fill=\"#35c7d3\"/><circle cx=\"58\" cy=\"65\" r=\"3\" fill=\"#0f172a\"/><circle cx=\"70\" cy=\"65\" r=\"3\" fill=\"#0f172a\"/>",
    virustotal: "<circle cx=\"64\" cy=\"64\" r=\"34\" fill=\"#394eff\" opacity=\".9\"/><path d=\"M64 29v70M29 64h70M39 39l50 50M89 39 39 89\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/>",
    ai_gateway: "<path d=\"M28 64h25M75 64h25M64 53v-25M64 75v25\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#4f8ee8\"/><rect x=\"53\" y=\"53\" width=\"22\" height=\"22\" rx=\"6\" fill=\"#35c7d3\"/><circle cx=\"28\" cy=\"64\" r=\"8\" fill=\"#4f8ee8\"/><circle cx=\"100\" cy=\"64\" r=\"8\" fill=\"#4f8ee8\"/><text x=\"64\" y=\"105\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"17\" font-weight=\"800\" fill=\"#35c7d3\">AI</text>",
    composio: "<path d=\"m64 22 38 42-38 42-38-42z\" fill=\"#6d5dfc\" opacity=\".24\"/><path d=\"m64 22 38 42-38 42-38-42zM26 64h76M64 22l-16 42 16 42 16-42z\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#6d5dfc\"/><text x=\"64\" y=\"65\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"19\" font-weight=\"800\" fill=\"#35c7d3\">C</text>",
    manus: "<circle cx=\"64\" cy=\"64\" r=\"38\" fill=\"#1f2937\"/><path d=\"M39 88V40l25 25 25-25v48\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"7\" stroke=\"#35c7d3\"/><circle cx=\"64\" cy=\"64\" r=\"7\" fill=\"#9b7cf0\"/>",
    huggingface: "<circle cx=\"64\" cy=\"64\" r=\"38\" fill=\"#ffd21e\"/><circle cx=\"51\" cy=\"57\" r=\"5\" fill=\"#111827\"/><circle cx=\"77\" cy=\"57\" r=\"5\" fill=\"#111827\"/><path d=\"M48 76c9 9 23 9 32 0\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#111827\"/><text x=\"64\" y=\"95\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"17\" font-weight=\"800\" fill=\"#111827\">HF</text>",
    evomap: "<path d=\"M26 36 52 26l24 10 26-10v66l-26 10-24-10-26 10z\" fill=\"#6fca8f\" opacity=\".18\"/><path d=\"M52 26v66M76 36v66M38 78c16-28 37-31 52-11\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#6fca8f\"/>",
    mcp: "<path d=\"M48 29v24M80 29v24M42 53h44v15c0 12-10 22-22 22S42 80 42 68zM64 90v14\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#9b7cf0\"/><path d=\"M48 68h32\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><text x=\"64\" y=\"64\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"18\" font-weight=\"800\" fill=\"#35c7d3\">M</text>",
    mcp_server: "<rect x=\"31\" y=\"28\" width=\"66\" height=\"72\" rx=\"10\" fill=\"#9b7cf0\" opacity=\".16\"/><path d=\"M31 38h66M31 64h66M31 90h66M45 51h.1M45 77h.1\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#9b7cf0\"/><path d=\"M78 51h10M78 77h10\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><text x=\"64\" y=\"64\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"18\" font-weight=\"800\" fill=\"#35c7d3\">M</text>",
    a2a: "<path d=\"M31 48h42M61 36l12 12-12 12M97 80H55M67 68 55 80l12 12\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#35c7d3\"/><text x=\"64\" y=\"64\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"17\" font-weight=\"800\" fill=\"#4f8ee8\">A2A</text>",
    ollama: "<circle cx=\"64\" cy=\"64\" r=\"38\" fill=\"#f8fafc\"/><circle cx=\"64\" cy=\"64\" r=\"20\" fill=\"#7da3c8\" opacity=\".65\"/><circle cx=\"64\" cy=\"64\" r=\"9\" fill=\"#f8fafc\"/><text x=\"64\" y=\"105\" text-anchor=\"middle\" dominant-baseline=\"middle\" font-family=\"Geist, Inter, Segoe UI, Arial, sans-serif\" font-size=\"18\" font-weight=\"800\" fill=\"#7da3c8\">O</text>",
    danger_zone: "<path d=\"m64 24 42 76H22z\" fill=\"#ef6f78\" opacity=\".26\"/><path d=\"m64 24 42 76H22zM64 50v25M64 90h.1\" fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"6\" stroke=\"#ef6f78\"/>",
});

function ensureConfigSidebarIconSymbols() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('config-sidebar-icon-symbols')) return;
    const sprite = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sprite.id = 'config-sidebar-icon-symbols';
    sprite.setAttribute('class', 'config-sidebar-icon-symbols');
    sprite.setAttribute('aria-hidden', 'true');
    sprite.setAttribute('focusable', 'false');
    sprite.innerHTML = Object.keys(CONFIG_SIDEBAR_ICON_SYMBOLS).map(key => {
        return '<symbol id="' + CONFIG_SIDEBAR_ICON_SYMBOL_PREFIX + key + '" viewBox="0 0 128 128">' + CONFIG_SIDEBAR_ICON_SYMBOLS[key] + '</symbol>';
    }).join('');
    (document.body || document.documentElement).appendChild(sprite);
}

function createConfigSidebarIcon(key) {
    const iconKey = Object.prototype.hasOwnProperty.call(CONFIG_SIDEBAR_ICON_SLOTS, key) ? key : 'overview';
    const slot = CONFIG_SIDEBAR_ICON_SLOTS[iconKey];
    const maxSlot = CONFIG_SIDEBAR_ICON_GRID.columns * CONFIG_SIDEBAR_ICON_GRID.rows;
    const safeSlot = Number.isInteger(slot) && slot >= 0 && slot < maxSlot ? slot : CONFIG_SIDEBAR_ICON_SLOTS.overview;
    const symbolHref = '#' + CONFIG_SIDEBAR_ICON_SYMBOL_PREFIX + iconKey;
    ensureConfigSidebarIconSymbols();
    return '<span class="config-sidebar-icon-sprite config-icon-slot-' + safeSlot + '" aria-hidden="true"><svg class="config-sidebar-icon-svg" viewBox="0 0 128 128" focusable="false" aria-hidden="true"><use href="' + symbolHref + '"></use></svg></span>';
}

function buildSidebar() {
    const sb = document.getElementById('sidebar');
    sb.innerHTML = '';
    let lastWasIntSub = false;

    const search = document.createElement('div');
    search.className = 'cfg-sidebar-search';
    search.id = 'sidebarSearch';
    search.innerHTML = `
        <label for="sidebarSearchInput" class="cfg-visually-hidden">${escapeHtml(t('config.sidebar.search_placeholder'))}</label>
        <svg class="cfg-sidebar-search-icon cfg-ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>
        <input type="search" id="sidebarSearchInput" class="cfg-sidebar-search-input pw-search"
            placeholder="${escapeHtml(t('config.sidebar.search_placeholder'))}"
            data-i18n-placeholder="config.sidebar.search_placeholder"
            autocomplete="off" spellcheck="false" value="${escapeHtml(sidebarSearchQuery)}">
        <button type="button" class="cfg-sidebar-search-clear${sidebarSearchQuery ? '' : ' hidden'}" id="sidebarSearchClear"
            title="${escapeHtml(t('config.common.clear'))}" aria-label="${escapeHtml(t('config.common.clear'))}">✕</button>
    `;
    sb.appendChild(search);

    const filter = document.createElement('div');
    filter.className = 'cfg-sidebar-filter';
    filter.id = 'sidebarFilter';
    const filterOn = localStorage.getItem(ONLY_ACTIVE_KEY) === '1';
    filter.innerHTML = `
        <label class="cfg-sidebar-filter-label" for="sidebarOnlyActive" title="${escapeHtml(t('config.sidebar.only_active_desc'))}">
            <input type="checkbox" role="switch" id="sidebarOnlyActive" class="cfg-sidebar-filter-input" aria-describedby="sidebarOnlyActiveDesc"${filterOn ? ' checked' : ''}>
            <span>${escapeHtml(t('config.sidebar.only_active'))}</span>
        </label>
        <span id="sidebarOnlyActiveDesc" class="cfg-visually-hidden">${escapeHtml(t('config.sidebar.only_active_desc'))}</span>
    `;
    sb.appendChild(filter);

    const overviewItem = document.createElement('button');
    overviewItem.type = 'button';
    overviewItem.className = 'sidebar-item pw-overview-nav' + (activeSection === 'overview' ? ' active' : '');
    overviewItem.dataset.section = 'overview';
    overviewItem.dataset.searchLabel = t('config.precision.overview_title');
    overviewItem.dataset.searchDesc = t('config.precision.overview_desc');
    overviewItem.dataset.searchGroup = t('config.precision.workspace_label');
    overviewItem.innerHTML = `<span class="icon" aria-hidden="true">${createConfigSidebarIcon('overview')}</span><span class="sidebar-item-label">${escapeHtml(t('config.precision.overview_title'))}</span>`;
    overviewItem.onclick = () => navigateToConfigSection('overview');
    sb.appendChild(overviewItem);

    SECTIONS.forEach((group, groupIndex) => {
        const groupName = group.group;
        const groupId = sectionGroupId(group, groupIndex);
        const isCollapsed = collapsedGroups.has(groupId);

        // Insert section divider before first integration sub-group
        if (group.sectionDivider && !lastWasIntSub) {
            const divider = document.createElement('div');
            divider.className = 'sidebar-section-divider';
            divider.textContent = group.sectionDivider;
            sb.appendChild(divider);
        }
        lastWasIntSub = !!group.integrationSubGroup;

        // Create collapsible group container
        const groupDiv = document.createElement('div');
        groupDiv.className = 'sidebar-group'
            + (isCollapsed ? ' collapsed' : '')
            + (group.integrationSubGroup ? ' integration-subgroup' : '');
        groupDiv.dataset.groupId = groupId;

        // Group header (collapsible)
        const header = document.createElement('button');
        header.type = 'button';
        header.className = 'sidebar-group-header'
            + (group.dangerGroup ? ' danger-group' : '')
            + (group.integrationSubGroup ? ' integration-subgroup-header' : '');
        header.innerHTML = `
                    <span class="sidebar-group-title">${groupName}</span>
                    <span class="sidebar-group-arrow">▼</span>
                `;
        header.onclick = () => toggleGroup(groupId, groupDiv);

        // Group content (items)
        const content = document.createElement('div');
        content.className = 'sidebar-group-content';
        const contentId = 'sidebar-group-content-' + groupId;
        content.id = contentId;
        content.style.maxHeight = isCollapsed ? '0' : 'none';
        header.setAttribute('aria-controls', contentId);
        header.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');

        group.items.forEach(s => {
            const blockedReason = sectionBlockedReason(s.key);
            const isBlocked = shouldBlockUnavailableSection(s.key) && blockedReason !== '';
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'sidebar-item'
                + (s.key === activeSection ? ' active' : '')
                + (group.dangerGroup ? ' danger-item' : '')
                + (group.integrationSubGroup ? ' integration-sub-item' : '')
                + (isBlocked ? ' sidebar-item-disabled' : '');
            item.dataset.section = s.key;
            item.dataset.searchLabel = s.label;
            item.dataset.searchDesc = s.desc || '';
            item.dataset.searchGroup = groupName;
            item.dataset.searchFields = JSON.stringify(configSearchEntriesForSection(s.key));
            if (isBlocked) {
                item.title = blockedReason;
                item.disabled = true;
            }
            item.dataset.baseTitle = item.title || '';
            item.innerHTML = '<span class="icon" aria-hidden="true">' + createConfigSidebarIcon(s.key) + '</span><span class="sidebar-item-label">' + escapeHtml(s.label) + '</span>'
                + '<span class="cfg-state-dot cfg-state-none" aria-hidden="true"></span><span class="cfg-visually-hidden cfg-state-text" id="cfg-state-text-' + escapeAttr(s.key) + '"></span>';
            item.onclick = () => {
                if (shouldBlockUnavailableSection(s.key) && sectionBlockedReason(s.key)) return;
                if (item.dataset.searchTarget) navigateToConfigSection(s.key, { focusPath: item.dataset.searchTarget });
                else navigateToConfigSection(s.key);
            };
            content.appendChild(item);
        });

        groupDiv.appendChild(header);
        groupDiv.appendChild(content);
        sb.appendChild(groupDiv);
    });

    const noResults = document.createElement('div');
    noResults.className = 'cfg-sidebar-no-results hidden';
    noResults.id = 'sidebarSearchNoResults';
    noResults.textContent = t('config.sidebar.no_results');
    sb.appendChild(noResults);

    const filterEmpty = document.createElement('div');
    filterEmpty.className = 'cfg-sidebar-no-results hidden';
    filterEmpty.id = 'sidebarFilterEmpty';
    filterEmpty.textContent = t('config.sidebar.only_active_empty');
    sb.appendChild(filterEmpty);

    initSidebarSearch();
    initSidebarFilter();
    if (sidebarSearchQuery) applySidebarSearch(sidebarSearchQuery);
    syncSidebarActiveState(activeSection);
    updateSidebarStates();
}

// ── Section state dots and the "only active" filter ──
let sidebarStateTimer = 0;

function scheduleSidebarStateUpdate() {
    clearTimeout(sidebarStateTimer);
    sidebarStateTimer = setTimeout(updateSidebarStates, 150);
}

// State of one section for the dots and the overview: {state, reason, blocked}.
function configSectionStateOf(key) {
    const result = window.AuraConfigSectionState ? window.AuraConfigSectionState.state(key) : { state: 'none', reason: '' };
    const blockedReason = shouldBlockUnavailableSection(key) ? sectionBlockedReason(key) : '';
    return { state: result.state, reason: result.reason, blocked: blockedReason };
}

function sectionStateText(state, reason) {
    if (!window.AuraConfigSectionState) return '';
    const label = window.AuraConfigSectionState.stateLabel(state);
    return reason ? label + ': ' + reason : label;
}

function updateSidebarStates() {
    const items = document.querySelectorAll('#sidebar .sidebar-item[data-section]');
    items.forEach(item => {
        const key = item.dataset.section;
        if (key === 'overview') return;
        const { state, reason } = configSectionStateOf(key);
        const shown = state === 'active' || state === 'configured' || state === 'error' || state === 'degraded' || state === 'restart';
        const dot = item.querySelector('.cfg-state-dot');
        const hidden = item.querySelector('.cfg-state-text');
        item.dataset.state = state;
        if (dot) dot.className = 'cfg-state-dot cfg-state-' + (shown ? state : 'none');
        if (hidden) hidden.textContent = shown ? sectionStateText(state, reason) : '';
        if (shown) item.setAttribute('aria-describedby', hidden.id); else item.removeAttribute('aria-describedby');
        if (!item.disabled) item.title = shown ? sectionStateText(state, reason) : item.dataset.baseTitle;
    });
    applySidebarFilter();
}

function sidebarOnlyActive() {
    const box = document.getElementById('sidebarOnlyActive');
    return !!box && box.checked;
}

// The filter has its own hiding class, so it combines with the search (.hidden).
function applySidebarFilter() {
    const only = sidebarOnlyActive();
    let shownItems = 0;
    document.querySelectorAll('#sidebar .sidebar-group').forEach(groupEl => {
        let groupShown = 0;
        groupEl.querySelectorAll('.sidebar-item').forEach(item => {
            const state = item.dataset.state || 'none';
            const keep = !only || item.dataset.section === activeSection || state === 'active' || state === 'error' || state === 'degraded' || state === 'restart';
            item.classList.toggle('cfg-filter-hidden', !keep);
            if (keep && !item.classList.contains('hidden')) groupShown++;
        });
        groupEl.classList.toggle('cfg-filter-hidden', only && groupShown === 0);
        shownItems += groupShown;
    });
    const empty = document.getElementById('sidebarFilterEmpty');
    const searching = getSidebarSearchTerms(sidebarSearchQuery).length > 0;
    const noResults = document.getElementById('sidebarSearchNoResults');
    const searchMissed = searching && !!noResults && !noResults.classList.contains('hidden');
    // A search without hits shows its own message; hits that the filter hides still need the hint.
    if (empty) empty.classList.toggle('hidden', !(only && shownItems === 0 && !searchMissed));
}

function initSidebarFilter() {
    const box = document.getElementById('sidebarOnlyActive');
    if (!box) return;
    box.addEventListener('change', () => {
        localStorage.setItem(ONLY_ACTIVE_KEY, box.checked ? '1' : '0');
        if (box.checked && !getSidebarSearchTerms(sidebarSearchQuery).length) {
            // Open the groups that have something to show.
            document.querySelectorAll('#sidebar .sidebar-group').forEach(groupEl => {
                if (!groupEl.querySelector('.sidebar-item[data-state="active"], .sidebar-item[data-state="error"], .sidebar-item[data-state="restart"]')) return;
                if (collapsedGroups.has(groupEl.dataset.groupId)) toggleGroup(groupEl.dataset.groupId, groupEl);
            });
        }
        applySidebarFilter();
    });
}

document.addEventListener('cfg:statechange', scheduleSidebarStateUpdate);
['aura-config-section-status', 'aura-config-section-marker'].forEach(name => {
    document.addEventListener(name, () => {
        updateSidebarStates();
        if (activeSection === 'overview' && document.querySelector('#content .pw-overview')) renderConfigOverview();
    });
});

function initSidebarSearch() {
    const input = document.getElementById('sidebarSearchInput');
    const clear = document.getElementById('sidebarSearchClear');
    if (!input || !clear) return;

    input.addEventListener('input', () => {
        sidebarSearchQuery = input.value;
        clear.classList.toggle('hidden', !sidebarSearchQuery);
        clearTimeout(sidebarSearchDebounceTimer);
        sidebarSearchDebounceTimer = setTimeout(() => applySidebarSearch(sidebarSearchQuery), 150);
    });
    input.addEventListener('keydown', handleSidebarSearchKeys);
    clear.addEventListener('click', () => clearSidebarSearch(true));
}

function getSidebarSearchTerms(query) {
    return (query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function flattenConfigSchemaFields(fields, entries = []) {
    (fields || []).forEach(field => {
        if (field.type === 'object' && Array.isArray(field.children)) {
            flattenConfigSchemaFields(field.children, entries);
            return;
        }
        const path = field.key || field.yaml_key || '';
        const help = helpTexts[path];
        const helpText = help ? (help[lang] || help.en || '') : '';
        entries.push({
            path,
            label: fieldLabelText(path, field.yaml_key || path.split('.').pop()),
            help: helpText
        });
    });
    return entries;
}

function configSearchEntriesForSection(sectionKey) {
    const owners = Object.entries(window.AuraConfigCatalog?.searchSections || {});
    return flattenConfigSchemaFields(schema).filter(field => {
        const owner = owners.find(([, paths]) => paths.some(path => field.path === path || field.path.startsWith(path + '.')));
        return (owner ? owner[0] : field.path.split('.')[0]) === sectionKey;
    });
}

// Rules per config path: schema numbers, then name-derived defaults (catalog.deriveValidationRule),
// then the explicit catalog table, which always wins. Cached for the loaded schema.
let configRulesCache = null;
function configValidationRules() {
    if (configRulesCache && configRulesCache.schema === schema) return configRulesCache.rules;
    const catalog = window.AuraConfigCatalog || {};
    const result = {};
    const collect = fields => (fields || []).forEach(field => {
        if (field.type === 'object' && Array.isArray(field.children)) {
            collect(field.children);
            return;
        }
        const derived = typeof catalog.deriveValidationRule === 'function' ? catalog.deriveValidationRule(field.key, field.type) : null;
        if (derived) result[field.key] = derived;
        else if (field.type === 'int' || field.type === 'float') result[field.key] = { type: 'number' };
    });
    collect(schema);
    const rules = Object.assign(result, catalog.validationRules || {});
    configRulesCache = { schema, rules };
    return rules;
}

function sidebarItemMatches(item, terms) {
    let searchFields = [];
    try { searchFields = JSON.parse(item.dataset.searchFields || '[]'); } catch (_) { }
    const haystack = [
        item.dataset.searchLabel || '',
        item.dataset.searchDesc || '',
        item.dataset.searchGroup || '',
        ...searchFields.flatMap(entry => [entry.label || '', entry.help || '', entry.path || ''])
    ].join(' ').toLowerCase();
    return terms.every(term => haystack.includes(term));
}

function matchingConfigFieldPath(item, terms) {
    let entries = [];
    try { entries = JSON.parse(item.dataset.searchFields || '[]'); } catch (_) { }
    const match = entries.find(entry => terms.every(term => (entry.label || '').toLowerCase().includes(term))) || entries.find(entry => {
        const haystack = [entry.label || '', entry.help || '', entry.path || ''].join(' ').toLowerCase();
        return terms.every(term => haystack.includes(term));
    });
    return match ? match.path : '';
}

function highlightSidebarLabel(label, terms) {
    if (!terms.length) return escapeHtml(label);
    const uniqueTerms = [...new Set(terms)].sort((a, b) => b.length - a.length);
    const pattern = uniqueTerms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    if (!pattern) return escapeHtml(label);
    // Match the original text; marking an HTML entity can corrupt its escaping.
    const fragment = document.createDocumentFragment();
    const expression = new RegExp(pattern, 'gi');
    let offset = 0;
    for (const match of String(label).matchAll(expression)) {
        fragment.appendChild(document.createTextNode(String(label).slice(offset, match.index)));
        const mark = document.createElement('mark');
        mark.className = 'cfg-search-match';
        mark.textContent = match[0];
        fragment.appendChild(mark);
        offset = match.index + match[0].length;
    }
    fragment.appendChild(document.createTextNode(String(label).slice(offset)));
    const holder = document.createElement('span');
    holder.appendChild(fragment);
    return holder.innerHTML;
}

function applySidebarSearch(query) {
    const terms = getSidebarSearchTerms(query);
    const clear = document.getElementById('sidebarSearchClear');
    const noResults = document.getElementById('sidebarSearchNoResults');
    let visibleItems = 0;

    if (clear) clear.classList.toggle('hidden', !terms.length);
    if (!terms.length) {
        clearSidebarSearch(false);
        return;
    }

    if (!sidebarSearchSnapshot) sidebarSearchSnapshot = new Set(collapsedGroups);

    document.querySelectorAll('.sidebar-group').forEach(groupEl => {
        const titleEl = groupEl.querySelector('.sidebar-group-title');
        const content = groupEl.querySelector('.sidebar-group-content');
        const groupName = titleEl ? titleEl.textContent.trim() : '';
        const groupMatches = terms.every(term => groupName.toLowerCase().includes(term));
        let groupVisibleItems = 0;

        groupEl.querySelectorAll('.sidebar-item').forEach(itemEl => {
            const isMatch = groupMatches || sidebarItemMatches(itemEl, terms);
            itemEl.dataset.searchTarget = isMatch ? matchingConfigFieldPath(itemEl, terms) : '';
            itemEl.classList.toggle('hidden', !isMatch);
            itemEl.classList.remove('search-focused');
            const labelEl = itemEl.querySelector('.sidebar-item-label');
            if (labelEl) {
                labelEl.innerHTML = highlightSidebarLabel(itemEl.dataset.searchLabel || '', terms);
            }
            if (isMatch) {
                groupVisibleItems++;
                visibleItems++;
            }
        });

        groupEl.classList.toggle('hidden', groupVisibleItems === 0);
        groupEl.classList.toggle('collapsed', groupVisibleItems === 0);
        if (content) content.style.maxHeight = groupVisibleItems > 0 ? 'none' : '0';
    });

    sidebarSearchFocusedIndex = -1;
    if (noResults) noResults.classList.toggle('hidden', visibleItems > 0);
    applySidebarFilter();
}

function clearSidebarSearch(focusInput) {
    sidebarSearchQuery = '';
    sidebarSearchFocusedIndex = -1;
    const input = document.getElementById('sidebarSearchInput');
    const clear = document.getElementById('sidebarSearchClear');
    const noResults = document.getElementById('sidebarSearchNoResults');
    if (input) input.value = '';
    if (clear) clear.classList.add('hidden');
    if (noResults) noResults.classList.add('hidden');

    document.querySelectorAll('.sidebar-group').forEach(groupEl => {
        const titleEl = groupEl.querySelector('.sidebar-group-title');
        const content = groupEl.querySelector('.sidebar-group-content');
        const isCollapsed = sidebarSearchSnapshot ? sidebarSearchSnapshot.has(groupEl.dataset.groupId) : collapsedGroups.has(groupEl.dataset.groupId);

        groupEl.classList.remove('hidden');
        groupEl.classList.toggle('collapsed', isCollapsed);
        if (content) content.style.maxHeight = isCollapsed ? '0' : 'none';
    });

    document.querySelectorAll('.sidebar-item').forEach(itemEl => {
        itemEl.classList.remove('hidden', 'search-focused');
        itemEl.dataset.searchTarget = '';
        const labelEl = itemEl.querySelector('.sidebar-item-label');
        if (labelEl) labelEl.textContent = itemEl.dataset.searchLabel || '';
    });

    if (sidebarSearchSnapshot) {
        collapsedGroups.clear();
        sidebarSearchSnapshot.forEach(groupId => collapsedGroups.add(groupId));
        sidebarSearchSnapshot = null;
    }

    applySidebarFilter();

    if (focusInput && input) input.focus();
}

function getVisibleSidebarSearchItems() {
    return [...document.querySelectorAll('.sidebar-item:not(.hidden):not(.cfg-filter-hidden):not(.sidebar-item-disabled)')]
        .filter(item => !item.closest('.sidebar-group.hidden, .sidebar-group.cfg-filter-hidden'));
}

function focusSidebarSearchItem(index) {
    const items = getVisibleSidebarSearchItems();
    document.querySelectorAll('.sidebar-item.search-focused').forEach(item => item.classList.remove('search-focused'));
    if (!items.length) {
        sidebarSearchFocusedIndex = -1;
        return;
    }
    sidebarSearchFocusedIndex = (index + items.length) % items.length;
    const item = items[sidebarSearchFocusedIndex];
    item.classList.add('search-focused');
    item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function handleSidebarSearchKeys(event) {
    if (event.key === 'Escape') {
        event.preventDefault();
        clearSidebarSearch(true);
        return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') return;

    const items = getVisibleSidebarSearchItems();
    if (!items.length) return;
    event.preventDefault();

    if (event.key === 'ArrowDown') {
        focusSidebarSearchItem(sidebarSearchFocusedIndex + 1);
    } else if (event.key === 'ArrowUp') {
        focusSidebarSearchItem(sidebarSearchFocusedIndex - 1);
    } else if (event.key === 'Enter') {
        const item = items[sidebarSearchFocusedIndex >= 0 ? sidebarSearchFocusedIndex : 0];
        if (item && item.dataset.section) {
            if (item.dataset.searchTarget) navigateToConfigSection(item.dataset.section, { focusPath: item.dataset.searchTarget });
            else navigateToConfigSection(item.dataset.section);
        }
    }
}

function toggleGroup(groupId, groupDiv) {
    if (getSidebarSearchTerms(sidebarSearchQuery).length) return;
    const isCollapsed = collapsedGroups.has(groupId);
    const content = groupDiv.querySelector('.sidebar-group-content');

    if (isCollapsed) {
        collapsedGroups.delete(groupId);
        groupDiv.classList.remove('collapsed');
        content.style.maxHeight = content.scrollHeight + 'px';
        setTimeout(() => content.style.maxHeight = 'none', 300);
    } else {
        collapsedGroups.add(groupId);
        groupDiv.classList.add('collapsed');
        content.style.maxHeight = content.scrollHeight + 'px';
        setTimeout(() => content.style.maxHeight = '0', 0);
    }
    const headerBtn = groupDiv.querySelector('.sidebar-group-header');
    if (headerBtn) headerBtn.setAttribute('aria-expanded', isCollapsed ? 'true' : 'false');
    saveCollapsedGroups();
}


function hasUnsavedConfigChanges() {
    if (typeof window.sipHasUnsavedChanges === 'function' && window.sipHasUnsavedChanges()) return true;
    if (typeof window.telephoneAgentHasUnsavedChanges === 'function' && window.telephoneAgentHasUnsavedChanges()) return true;
    // Realtime speech profiles save with their own button, so they only guard navigation.
    if (activeSection === 'realtime_speech' && typeof window.realtimeSpeechHasUnsavedChanges === 'function' && window.realtimeSpeechHasUnsavedChanges()) return true;
    if (window.AuraConfigState) return window.AuraConfigState.isDirty();
    return isDirty && collectSnapshot() !== initialSnapshot;
}

function normalizeSectionKey(key) {
    if (!hasVisibleSection(key)) return 'server';
    if (shouldBlockUnavailableSection(key) && sectionBlockedReason(key)) return 'server';
    return key;
}

async function confirmDiscardUnsavedChanges() {
    if (!hasUnsavedConfigChanges()) return true;
    return showModal(
        t('config.unsaved_changes.title'),
        t('config.unsaved_changes.message'),
        true,
        {
            confirmText: t('config.unsaved_changes.discard'),
            cancelText: t('config.unsaved_changes.stay')
        }
    );
}

function showUnsavedChangesDecision() {
    return new Promise(resolve => {
        const previous = document.getElementById('cfg-unsaved-decision');
        if (previous) previous.remove();

        const overlay = document.createElement('div');
        overlay.id = 'cfg-unsaved-decision';
        overlay.className = 'modal-overlay open active pw-unsaved-overlay';
        overlay.innerHTML = `<div class="modal-card pw-unsaved-card" role="dialog" aria-modal="true" aria-labelledby="cfg-unsaved-title">
            <div class="pw-unsaved-eyebrow">${escapeHtml(t('config.save_bar.unsaved_changes'))}</div>
            <h2 id="cfg-unsaved-title" class="modal-title">${escapeHtml(t('config.unsaved_changes.title'))}</h2>
            <p class="modal-desc">${escapeHtml(t('config.unsaved_changes.message'))}</p>
            <div class="modal-actions pw-unsaved-actions">
                <button type="button" class="btn btn-secondary" data-decision="stay">${escapeHtml(t('config.unsaved_changes.stay'))}</button>
                <button type="button" class="btn btn-secondary" data-decision="discard">${escapeHtml(t('config.unsaved_changes.discard'))}</button>
                <button type="button" class="btn-save" data-decision="save">${escapeHtml(t('config.unsaved_changes.save_and_continue'))}</button>
            </div>
        </div>`;

        function close(decision) {
            document.removeEventListener('keydown', onKeyDown);
            overlay.remove();
            resolve(decision);
        }

        function onKeyDown(event) {
            if (event.key === 'Escape') close('stay');
        }

        overlay.addEventListener('click', event => {
            if (event.target === overlay) close('stay');
            const button = event.target.closest('[data-decision]');
            if (button) close(button.dataset.decision);
        });
        document.addEventListener('keydown', onKeyDown);
        document.body.appendChild(overlay);
        // The workspace modal controller captures the opener and manages focus.
    });
}

async function navigateToConfigSection(key, options = {}) {
    if (configSaveInFlight || document.querySelector('#content [data-config-saving]')) return false;
    const target = normalizeSectionKey(key);
    if (target === activeSection && !hasUnsavedConfigChanges()) {
        await selectSection(target, options);
        resetDirtySnapshot();
        return true;
    }
    if (hasUnsavedConfigChanges()) {
        const decision = await showUnsavedChangesDecision();
        if (decision === 'save') {
            const realtimeSpeechDirty = activeSection === 'realtime_speech'
                && typeof window.realtimeSpeechHasUnsavedChanges === 'function' && window.realtimeSpeechHasUnsavedChanges();
            if (realtimeSpeechDirty && !(typeof window.realtimeSpeechSaveUnsaved === 'function' && await window.realtimeSpeechSaveUnsaved())) return false;
            if (hasUnsavedConfigChanges() && (!await saveConfig() || hasUnsavedConfigChanges())) return false;
        } else if (decision === 'discard') {
            if (window.AuraConfigState) configData = window.AuraConfigState.discard();
            if (typeof window.sipDiscardUnsaved === 'function') window.sipDiscardUnsaved();
            if (typeof window.telephoneAgentDiscardUnsaved === 'function') window.telephoneAgentDiscardUnsaved();
        } else {
            // After Back the current entry is the section the user went back to (A) while the page
            // still shows B: push B again so A stays reachable ([A, B]) instead of overwriting A.
            if (window.location.hash !== '#' + activeSection) {
                history.pushState(null, '', '#' + activeSection);
            }
            return false;
        }
    }
    await selectSection(target, options);
    resetDirtySnapshot();
    return true;
}

function handleConfigBeforeUnload(event) {
    // Browsers only allow the native leave prompt here — custom modals are
    // blocked on document unload. In-app section switches use showUnsavedChangesDecision.
    if (!hasUnsavedConfigChanges()) return;
    event.preventDefault();
    event.returnValue = '';
    return '';
}

// Closes every open dialog (topmost first) through closeModal so canClose can veto; the unsaved-changes
// decision is not a config dialog. Returns false when a dialog stays open.
function closeConfigDialogsForNavigation() {
    const ctl = window.AuraModalController;
    for (let guard = 0; guard < 8; guard++) {
        const top = ctl && ctl.top();
        if (!top || top.id === 'cfg-unsaved-decision') return true;
        if (top.id) closeModal(top.id, 'navigation');
        else _closeOverlay(top, 'navigation');
        if (ctl.top() === top) return false;
    }
    return true;
}

// "#virtual_desktop?virtual_desktop.code_studio.allow_network" is a section and the setting in it to look at.
function readConfigHash() {
    const [key, field = ''] = (window.location.hash || '').replace(/^#/, '').split('?');
    return { key, field };
}

function handleConfigHashChange() {
    const { key: asked, field } = readConfigHash();
    const key = asked || 'overview';
    if (key === activeSection) {
        if (field) history.replaceState(null, '', '#' + key);
        focusConfigField(field);
        return;
    }
    // Back/forward with a dialog open: dialog edits are not in the draft, so the unsaved guard would not
    // stop the switch. Let the dialog veto (canClose); if it stays open keep the current section.
    if (!closeConfigDialogsForNavigation()) {
        history.pushState(null, '', '#' + activeSection);
        return;
    }
    // The address bar already holds the new hash (back/forward, typed hash): no new entry, and an
    // unknown hash is normalised in place. Leaving is refused by the unsaved-changes guard, which
    // restores the old hash.
    navigateToConfigSection(key, { scrollBehavior: 'auto', history: 'replace', focusPath: field });
}

function syncSidebarActiveState(key) {
    document.querySelectorAll('.sidebar-item').forEach(el => {
        const active = el.dataset.section === key;
        el.classList.toggle('active', active);
        if (active) el.setAttribute('aria-current', 'page');
        else el.removeAttribute('aria-current');
    });
}

function syncToggleA11y(toggle) {
    if (!toggle) return;
    const disabled = toggle.disabled === true || toggle.classList.contains('cfg-toggle-disabled') || toggle.getAttribute('aria-disabled') === 'true';
    const on = toggle.classList.contains('on');
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-checked', on ? 'true' : 'false');
    toggle.setAttribute('tabindex', disabled ? '-1' : '0');
    if (disabled) toggle.setAttribute('aria-disabled', 'true');
    else toggle.removeAttribute('aria-disabled');
}

function enhanceConfigControls(root = document) {
    root.querySelectorAll('.toggle').forEach(toggle => {
        // Native checkbox switches already own their checked state and keyboard behavior.
        if (toggle.querySelector('input[type="checkbox"]')) return;
        syncToggleA11y(toggle);
        if (toggle.dataset.a11yBound === 'true') return;
        toggle.dataset.a11yBound = 'true';
        toggle.addEventListener('keydown', event => {
            if (event.key !== ' ' && event.key !== 'Enter') return;
            event.preventDefault();
            if (toggle.disabled === true || toggle.classList.contains('cfg-toggle-disabled') || toggle.getAttribute('aria-disabled') === 'true') return;
            const wasFocused = document.activeElement === toggle;
            const path = toggle.dataset.path || '';
            toggle.click();
            if (!wasFocused || toggle.isConnected || !path) return;
            const active = document.activeElement;
            if (active && active !== document.body && active !== document.documentElement) return;
            const replacement = [...document.querySelectorAll('.toggle[data-path]')].find(candidate =>
                candidate.dataset.path === path && candidate.tabIndex >= 0 && candidate.getClientRects().length > 0 &&
                !candidate.closest('[hidden], [aria-hidden="true"]'));
            if (replacement) replacement.focus({ preventScroll: true });
        });
    });
}

function loadRecentSections() {
    try {
        const value = JSON.parse(localStorage.getItem(CONFIG_RECENT_KEY) || '[]');
        return Array.isArray(value) ? value.filter(hasVisibleSection).filter(key => key !== 'overview').slice(0, CONFIG_RECENT_LIMIT) : [];
    } catch (_) {
        return [];
    }
}

function recordRecentSection(key) {
    if (!key || key === 'overview') return;
    const recent = loadRecentSections().filter(value => value !== key);
    recent.unshift(key);
    localStorage.setItem(CONFIG_RECENT_KEY, JSON.stringify(recent.slice(0, CONFIG_RECENT_LIMIT)));
}

function sectionMetadata(key) {
    for (const [groupIndex, group] of SECTIONS.entries()) {
        const section = group.items.find(item => item.key === key);
        if (section) return { ...section, group: group.group, groupId: sectionGroupId(group, groupIndex) };
    }
    return null;
}

function overviewStateDot(state, label) {
    return '<span class="cfg-state-dot cfg-state-' + state + '" aria-hidden="true"></span><span class="cfg-visually-hidden">' + escapeHtml(label) + ': </span>';
}

// Active integrations and what needs a look (error, restart, unavailable) for the overview.
function overviewStateBlocks() {
    const active = [];
    const attention = [];
    SECTIONS.forEach(group => group.items.forEach(section => {
        const { state, reason, blocked } = configSectionStateOf(section.key);
        if (state === 'error' || state === 'degraded' || state === 'restart') attention.push({ section, state, reason });
        else if (blocked) attention.push({ section, state: 'blocked', reason: blocked });
        else if (state === 'active') active.push(section);
    }));
    const activeMarkup = active.length
        ? active.map(section => `<button type="button" class="pw-state-chip" data-overview-section="${escapeAttr(section.key)}">${overviewStateDot('active', sectionStateText('active', ''))}${escapeHtml(section.label)}</button>`).join('')
        : `<div class="pw-overview-empty">${escapeHtml(t('config.overview.active_empty'))}</div>`;
    const attentionMarkup = attention.map(({ section, state, reason }) => `<button type="button" class="pw-attention-item" data-overview-section="${escapeAttr(section.key)}" data-state="${escapeAttr(state)}">
            ${overviewStateDot(state === 'blocked' ? 'error' : state, state === 'blocked' ? t('config.overview.blocked') : sectionStateText(state, ''))}<strong>${escapeHtml(section.label)}</strong>
            <span>${escapeHtml(reason)}</span>
        </button>`).join('');
    return `<section class="pw-overview-states" aria-labelledby="pw-active-title">
            <div class="pw-state-block pw-state-block-active">
                <h2 id="pw-active-title">${escapeHtml(t('config.overview.active_title'))}</h2>
                <div class="pw-state-list">${activeMarkup}</div>
            </div>
            ${attention.length ? `<div class="pw-state-block pw-state-block-attention">
                <h2 id="pw-attention-title">${escapeHtml(t('config.overview.attention_title'))}</h2>
                <div class="pw-attention-list" aria-labelledby="pw-attention-title">${attentionMarkup}</div>
            </div>` : ''}
        </section>`;
}

function renderConfigOverview() {
    const content = document.getElementById('content');
    const recent = loadRecentSections().map(sectionMetadata).filter(Boolean);
    const recentMarkup = recent.length
        ? recent.map(section => `<button type="button" class="pw-recent-card" data-overview-section="${escapeAttr(section.key)}">
            ${createConfigSidebarIcon(section.key)}<span class="pw-overview-card-kicker">${escapeHtml(section.group)}</span>
            <strong>${escapeHtml(section.label)}</strong>
        </button>`).join('')
        : `<div class="pw-overview-empty">${escapeHtml(t('config.precision.recent_empty'))}</div>`;
    const groupMarkup = SECTIONS.map(group => {
        const states = group.items.map(section => configSectionStateOf(section.key).state);
        const activeCount = states.filter(state => state === 'active').length;
        return `<section class="pw-overview-card${group.dangerGroup ? ' pw-overview-card-danger' : ''}">
        <div class="pw-overview-card-heading">
            <h2>${createConfigSidebarIcon(group.items[0].key)}${escapeHtml(group.group)}</h2>
            ${activeCount ? `<span class="pw-overview-card-active">${escapeHtml(t('config.overview.group_active').replace('{count}', String(activeCount)))}</span>` : ''}
            <span>${group.items.length}</span>
        </div>
        <div class="pw-overview-links">
            ${group.items.map((section, index) => {
                const state = states[index];
                const dot = state === 'none' || state === 'off' ? '' : overviewStateDot(state, sectionStateText(state, ''));
                return `<button type="button" data-overview-section="${escapeAttr(section.key)}"><span class="pw-overview-link-label">${dot}${escapeHtml(section.label)}</span><span aria-hidden="true">→</span></button>`;
            }).join('')}
        </div>
    </section>`;
    }).join('');

    content.innerHTML = `<div class="cfg-section active pw-overview">
        <div class="pw-overview-hero">
            <h1>${escapeHtml(t('config.precision.overview_title'))}</h1>
            <p>${escapeHtml(t('config.precision.overview_desc'))}</p>
        </div>
        ${overviewStateBlocks()}
        <section class="pw-overview-recent" aria-labelledby="pw-recent-title">
            <h2 id="pw-recent-title">${escapeHtml(t('config.precision.recent_title'))}</h2>
            <div class="pw-recent-grid">${recentMarkup}</div>
        </section>
        <section class="pw-overview-groups" aria-labelledby="pw-groups-title">
            <h2 id="pw-groups-title">${escapeHtml(t('config.precision.groups_title'))}</h2>
            <div class="pw-overview-grid">${groupMarkup}</div>
        </section>
    </div>`;
    content.querySelectorAll('[data-overview-section]').forEach(button => {
        button.addEventListener('click', () => navigateToConfigSection(button.dataset.overviewSection));
    });
}

function focusConfigField(path) {
    if (!path) return;
    requestAnimationFrame(() => {
        const field = document.querySelector('[data-path="' + CSS.escape(path) + '"]')
            || document.querySelector('[data-search-path="' + CSS.escape(path) + '"]')
            || (path.startsWith('sip.') ? document.querySelector('[data-sip="' + CSS.escape(path.slice(4)) + '"]') : null);
        if (!field) return;
        let disclosure = field.closest('details');
        while (disclosure) {
            disclosure.open = true;
            disclosure = disclosure.parentElement ? disclosure.parentElement.closest('details') : null;
        }
        const target = field.closest('.field-group, .pw-field') || field;
        target.classList.add('pw-field-focus');
        target.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        if (typeof field.focus === 'function') field.focus({ preventScroll: true });
        window.setTimeout(() => target.classList.remove('pw-field-focus'), 1800);
    });
}

function loadAdvancedSectionState() {
    try {
        const value = JSON.parse(localStorage.getItem(CONFIG_ADVANCED_KEY) || '{}');
        return value && typeof value === 'object' ? value : {};
    } catch (_) {
        return {};
    }
}

function isAdvancedConfigPath(path) {
    const catalog = window.AuraConfigCatalog || {};
    return catalog.sectionTiers?.[path] === 'advanced';
}

function enhanceConfigSectionLayout(key) {
    if (!key || key === 'overview') return;
    const section = document.querySelector('#content > .cfg-section.active');
    if (!section) return;
    window.AuraConfigForm?.layout(section, key);
    const heading = section.querySelector('.section-header');
    if (heading && !heading.querySelector('.config-sidebar-icon-sprite')) {
        heading.insertAdjacentHTML('afterbegin', createConfigSidebarIcon(key));
    }
    window.AuraConfigPresentation?.enhance(section);

    section.querySelectorAll('.field-group').forEach(group => group.classList.add('pw-field'));
    const validationRules = configValidationRules();
    const advancedFields = [...section.querySelectorAll('.field-group')].filter(group => {
        if (group.closest('.modal-overlay, .pw-modal-overlay, details')) return false;
        if (group.querySelector('.field-group, [role="alert"], .cfg-note-banner, .rs-security-note')) return false;
        const controls = [...group.querySelectorAll('[data-path]')];
        if (!controls.length || controls.some(control => control.required || validationRules[control.dataset.path]?.required)) return false;
        return group.dataset.tier === 'advanced' || controls.every(control => isAdvancedConfigPath(control.dataset.path));
    });
    const advancedState = loadAdvancedSectionState();
    // Preserve topic boundaries and field order: collapse only consecutive sibling fields.
    advancedFields.forEach(field => {
        let details = field.previousElementSibling;
        if (!details?.matches('.pw-advanced[data-config-disclosure]')) {
            details = document.createElement('details');
            details.className = 'pw-advanced';
            details.dataset.configDisclosure = field.querySelector('[data-path]').dataset.path;
            const stateKey = key + ':' + details.dataset.configDisclosure;
            details.open = advancedState[stateKey] === true;
            details.innerHTML = `<summary><span><strong>${escapeHtml(t('config.precision.advanced_title'))}</strong><small>${escapeHtml(t('config.precision.advanced_desc'))}</small></span><span class="pw-disclosure-mark" aria-hidden="true">+</span></summary><div class="pw-advanced-body"></div>`;
            field.before(details);
            details.addEventListener('toggle', () => {
                const nextState = loadAdvancedSectionState();
                nextState[stateKey] = details.open;
                try { localStorage.setItem(CONFIG_ADVANCED_KEY, JSON.stringify(nextState)); } catch (_) { /* Presentation remains usable without storage. */ }
            });
        }
        details.querySelector('.pw-advanced-body').appendChild(field);
    });
}

let configSectionObserverFrame = 0;
const configSectionObserver = new MutationObserver(() => {
    if (configSectionObserverFrame) return;
    configSectionObserverFrame = requestAnimationFrame(() => {
        configSectionObserverFrame = 0;
        enhanceConfigSectionLayout(activeSection);
    });
});
const configSectionObserverRoot = document.getElementById('content');
// Only watch direct children of #content. Watching subtree causes a feedback
// loop because enhanceConfigSectionLayout mutates the active section itself.
if (configSectionObserverRoot) {
    configSectionObserver.observe(configSectionObserverRoot, { childList: true });
}

// Switches rendered later (dialogs, async lists, editors) get role/tabindex and Space/Enter handling.
// enhanceConfigControls is idempotent (data-a11y-bound), so modules that call it themselves are fine.
const configToggleObserver = new MutationObserver(mutations => {
    for (const mutation of mutations) {
        mutation.addedNodes.forEach(node => {
            if (node.nodeType !== 1) return;
            if (node.matches('.toggle:not([data-a11y-bound])') && node.parentElement) enhanceConfigControls(node.parentElement);
            else if (node.querySelector('.toggle:not([data-a11y-bound])')) enhanceConfigControls(node);
        });
    }
});
configToggleObserver.observe(document.documentElement, { childList: true, subtree: true });

let configBaseTitle = '';

// Tab title: "<Section> · <page title>".
function updateConfigDocumentTitle(key) {
    if (!configBaseTitle) configBaseTitle = document.title;
    const section = sectionMetadata(key);
    const label = section ? section.label : t('config.precision.overview_title');
    document.title = label ? label + ' · ' + configBaseTitle : configBaseTitle;
}

async function selectSection(key, options = {}) {
    const { scrollBehavior = 'smooth', focusPath = '' } = options;
    key = normalizeSectionKey(key);
    // A section change by any route must not leave a dialog of the old section behind.
    if (key !== activeSection) closeConfigDialogsForNavigation();
    activeSection = key;
    recordRecentSection(key);
    updateSaveDockSection(key);
    if (window.AuraConfigState) window.AuraConfigState.beginSection(key);
    localStorage.setItem('aurago-cfg-section', key);
    // A user-initiated switch is a history entry (Back returns to the previous section); first load,
    // hash changes that already happened and normalisation replace the current entry.
    if (window.location.hash !== '#' + key) {
        if (options.history === 'replace') history.replaceState(null, '', '#' + key);
        else history.pushState(null, '', '#' + key);
    }
    updateConfigDocumentTitle(key);
    syncSidebarActiveState(key);
    // Auto-expand the group containing this section if it is collapsed
    let expandedTargetGroup = false;
    for (const [groupIndex, group] of SECTIONS.entries()) {
        const groupId = sectionGroupId(group, groupIndex);
        if (!getSidebarSearchTerms(sidebarSearchQuery).length && group.items.some(s => s.key === key) && collapsedGroups.has(groupId)) {
            const groupDiv = [...document.querySelectorAll('.sidebar-group')].find(el => el.dataset.groupId === groupId);
            if (groupDiv) {
                toggleGroup(groupId, groupDiv);
                expandedTargetGroup = true;
            }
            break;
        }
    }
    // The open section always stays in the "only active" list.
    applySidebarFilter();
    scrollActiveSidebarItemIntoView(scrollBehavior, expandedTargetGroup ? 320 : 0);
    window.dispatchEvent(new CustomEvent('cfg:section-leave'));
    await renderSection(key);
    const content = document.getElementById('content');
    if (content) content.scrollTop = 0;
    enhanceConfigSectionLayout(key);
    attachChangeListeners();
    document.dispatchEvent(new CustomEvent('cfg:section-rendered', { detail: { key, root: document.getElementById('content') } }));
    focusConfigField(focusPath);
    closeSidebar();
}

function renderOptimizations() {
    const agentData = configData['agent'] || {};
    const cbData = configData['circuit_breaker'] || {};
    const agentSchema = schema.find(s => s.yaml_key === 'agent');
    const cbSchema = schema.find(s => s.yaml_key === 'circuit_breaker');

    function agentF(...keys) {
        if (!agentSchema || !agentSchema.children) return [];
        return agentSchema.children.filter(f => keys.includes(f.yaml_key));
    }
    function cbF(...keys) {
        if (!cbSchema || !cbSchema.children) return [];
        return cbSchema.children.filter(f => keys.includes(f.yaml_key));
    }

    let html = '';

    // Group 1: Token & Context
    html += `<div class="cfg-group-title cfg-group-title-top">${t('config.section.optimizations.group.token_context')}</div>`;
    html += renderFields(
        agentF('optimizer_enabled', 'system_prompt_token_budget', 'adaptive_system_prompt_token_budget', 'context_window', 'memory_compression_char_limit'),
        agentData, 'agent'
    );

    // Group 2: Tool Context
    html += `<div class="cfg-group-title cfg-group-title-top">${t('config.section.optimizations.group.tool_context')}</div>`;
    html += renderFields(
        agentF('tool_output_limit', 'max_tool_guides', 'core_memory_max_entries', 'core_memory_cap_mode'),
        agentData, 'agent'
    );

    if (effectiveToolPolicy) {
        const p = effectiveToolPolicy;
        html += `<div class="wh-notice"><div><strong>${t('config.tool_policy.effective')}</strong><p>${escapeHtml(String(p.provider_profile || 'default'))} · ${t('config.tool_policy.tools')}: ${escapeHtml(String(p.max_tools))} · ${t('config.tool_policy.calls')}: ${escapeHtml(String(p.max_tool_calls))} · ${t('config.tool_policy.schema_tokens')}: ${escapeHtml(String(p.schema_tokens))} · ${t('config.tool_policy.guides')}: ${escapeHtml(String(p.max_guides))} · ${t('config.tool_policy.output_bytes')}: ${escapeHtml(String(p.output_bytes))}</p><small>${t('config.tool_policy.effective_help')}</small></div></div>`;
    }
    // Group 3: Tool Visibility
    if (configMigrationNotices.length) {
        html += `<div class="wh-notice"><div><strong>${t('config.tool_policy.migrations')}</strong><ul>${configMigrationNotices.map(path => `<li>${escapeHtml(path.startsWith('personality.inner_voice.error_streak_min') ? t('personality_legacy.deprecated') : path)}</li>`).join('')}</ul><small>${t('config.tool_policy.migrations_help')}</small></div></div>`;
    }
    html += `<div class="cfg-group-title cfg-group-title-top">${t('config.section.optimizations.group.tool_visibility')}</div>`;
    html += renderFields(
        agentF('adaptive_tools'),
        agentData, 'agent'
    );

    // Group 4: Safety Limits & Recovery
    html += `<div class="cfg-group-title cfg-group-title-top">${t('config.section.optimizations.group.safety_limits')}</div>`;
    html += renderFields(
        cbF('max_tool_calls', 'llm_timeout_seconds', 'maintenance_timeout_minutes', 'retry_intervals'),
        cbData, 'circuit_breaker'
    );
    html += renderFields(agentF('recovery'), agentData, 'agent');

    // Group 5: Background Processing
    html += `<div class="cfg-group-title cfg-group-title-top">${t('config.section.optimizations.group.background_tasks')}</div>`;
    html += renderFields(agentF('background_tasks'), agentData, 'agent');

    return html;
}

function personalitySectionNeedsHelperLLM() {
    const pers = (typeof configData === 'object' && configData.personality) || {};
    const syn = pers.emotion_synthesizer || {};
    const voice = pers.inner_voice || {};
    const wantsHelper = !!(pers.engine_v2 || syn.enabled || voice.enabled);
    return wantsHelper && !(configData.llm && configData.llm.helper_enabled);
}

function showConfigSectionError(section, error) {
    console.error('Config section unavailable', section.key, error);
    const content = document.getElementById('content');
    content.innerHTML = '<div class="cfg-section active"><h1 class="section-header">' + escapeHtml(section.label) + '</h1>'
        + '<p class="section-desc">' + escapeHtml(section.desc) + '</p>'
        + '<div class="cfg-error-state" role="alert">' + escapeHtml(t('config.refresh.load_error')) + '</div>'
        + '<button type="button" class="btn btn-secondary" data-config-retry>' + escapeHtml(t('config.refresh.retry')) + '</button></div>';
    content.querySelector('[data-config-retry]').addEventListener('click', () => selectSection(section.key));
}

async function renderSection(key) {
    if (key === 'overview') {
        renderConfigOverview();
        return;
    }
    let section = null;
    for (const group of SECTIONS) {
        const found = group.items.find(s => s.key === key);
        if (found) {
            section = found;
            break;
        }
    }
    if (!section) return;

    // Lazy-load section module if available
    const modInfo = SECTION_MODULES[key];
    if (modInfo) {
        try { await loadModule(modInfo.m); } catch (e) {
            showConfigSectionError(section, e);
            return;
        }
        const fn = window[modInfo.fn];
        if (typeof fn === 'function') {
            try {
                await fn(section);
            } catch (e) {
                showConfigSectionError(section, e);
            }
            return;
        }
        // The module loaded but did not provide its renderer: report it instead of
        // silently falling back to the generic renderer.
        showConfigSectionError(section, new Error('Section renderer "' + modInfo.fn + '" is missing from module ' + modInfo.m));
        return;
    }

    const data = configData[key] || {};
    const sectionSchema = schema.find(s => s.yaml_key === key);

    // Keys managed by other sections — skip in generic renderer
    const AGENT_SKIP_KEYS = new Set([
        'allow_shell', 'allow_python', 'allow_filesystem_write',
        'allow_network_requests', 'allow_remote_shell', 'allow_self_update', 'allow_package_manager',
        'allow_mcp',               // → Danger Zone
        'allow_unsafe_host_execution', // → Danger Zone
        'action_policy',           // → Danger Zone
        'allow_unsandboxed_shell', // → not rendered; preserve the explicit config-file host-shell grant
        'allow_web_scraper',        // → deprecated, migrated to tools.web_scraper.enabled
        'sudo_enabled',            // → Danger Zone
        'core_personality',         // → Prompts & Personas
        'additional_prompt',        // → Prompts & Personas
        'personality_v2_model',     // → managed by provider
        'personality_v2_url',       // → managed by provider
        'personality_v2_api_key',   // → managed by provider
        // → Optimierungen section
        'optimizer_enabled', 'system_prompt_token_budget', 'adaptive_system_prompt_token_budget',
        'context_window', 'memory_compression_char_limit',
        'tool_output_limit', 'max_tool_guides',
        'core_memory_max_entries', 'core_memory_cap_mode',
        'adaptive_tools', 'recovery', 'background_tasks',
        'output_compression'       // → Output Compression section
    ]);
    // Legacy fields superseded by provider management — hide from UI
    const EMBEDDINGS_SKIP_KEYS = new Set(['api_key', 'external_model', 'external_url', 'internal_model', 'corpus_max_size_mb']);
    // Legacy fields superseded by provider management — hide from UI
    const LLM_SKIP_KEYS = new Set(['api_key', 'base_url', 'model', 'use_native_functions', 'structured_outputs', 'multimodal', 'multimodal_provider_types_extra']);
    // Sections whose api_key/base_url/model are managed by provider entries
    const PROVIDER_MANAGED_SECTIONS = new Set(['vision', 'whisper']);
    // Tool sub-keys with dedicated sections — hide from generic 'tools' section
    const TOOLS_SKIP_KEYS = new Set([
        'web_scraper',    // → Web Scraper section
        'wikipedia',      // → Information Tools section
        'ddg_search',     // → Information Tools section
        'pdf_extractor',  // → Information Tools section
        'wol',            // → Network Tools section
        'stop_process',   // → Network Tools section
        'network_ping',   // → Network Tools section
        'network_scan',   // → Network Tools section
        'web_capture',    // → Network Tools section
        'form_automation',// → Network Tools section
        'upnp_scan',      // → Network Tools section
        'browser_automation', // → Browser Automation section
        'virtual_desktop',// → Virtual Desktop section
        'media_conversion',// → Media Conversion section
        'video_download', // → Video Download section
        'send_youtube_video', // → Video Download section
        'document_creator',// → Document Creator section
        'skill_manager',  // → Skill Manager section
        'daemon_skills'   // → Daemon Skills section
    ]);
    // Docker keys with a dedicated control in another section
    const DOCKER_SKIP_KEYS = new Set([
        'allow_host_access'   // → Danger Zone; a second control for the same path must not exist
    ]);

    let html = '<div class="cfg-section active">';
    html += '<div class="section-header">' + section.label + '</div>';
    html += '<div class="section-desc">' + section.desc + '</div>';

    // Generic feature-unavailability banner for sections with runtime checks
    const sectionFeatureKey = SECTION_FEATURE_MAP[key];
    if (sectionFeatureKey) {
        const fb = featureUnavailableBanner(sectionFeatureKey);
        if (fb) html += fb;
    }
    const sectionBlocked = sectionFeatureKey && shouldBlockUnavailableSection(key) && sectionLockReason(key) !== '';
    if (sectionBlocked) html += '<div class="feature-unavailable-fields">';

    // LLM settings only need a warning when a core helper path is disabled.
    if (key === 'llm') {
        if (!configData.llm || !configData.llm.helper_enabled) {
            html += `<div class="cfg-note-banner cfg-note-banner-warning">
                    \u{26A0} ${t('config.llm.helper_disabled_banner')}
                </div>`;
        }
    }

    // V2 mood, emotion synthesis, and lived notes need the Helper LLM.
    if (key === 'personality' && personalitySectionNeedsHelperLLM()) {
        html += `<div class="cfg-note-banner cfg-note-banner-warning" id="personality-helper-banner">
                    \u{26A0} ${t('personality_legacy.settings')}
                </div>`;
    }

    // Embeddings explanation
    if (key === 'embeddings') {
        html += `<div class="cfg-note-banner cfg-note-banner-info">
                    \u{1F9E0} ${t('config.embeddings.info_banner')}
                </div>`;
        html += `<div class="cfg-note-banner cfg-note-banner-warning">
                    ⚠️ ${t('config.embeddings.change_warning_banner')}
                </div>`;
        html += renderEmbeddingsRuntimeBlock();
        html += renderField('embeddings.corpus_max_size_mb', 'corpus_max_size_mb', configData.embeddings?.corpus_max_size_mb ?? 1024, 'embeddings', {type:'int'});
    }

    // Tools permissions warning
    if (key === 'tools') {
        html += `<div class="cfg-note-banner cfg-note-banner-warning">
                    ⚠️ ${t('config.tools.warning_banner')}
                </div>`;
    }

    // Information Tools — Wikipedia, DuckDuckGo, PDF Extractor (subset of tools config)
    if (key === 'info_tools' || key === 'network_tools') {
        if (key === 'info_tools') {
            html += `<div class="cfg-note-banner cfg-note-banner-info">
                        ℹ️ ${t('config.info_tools.always_active_banner')}
                    </div>`;
        }
        const toolsData = configData['tools'] || {};
        const toolsSchema = schema.find(s => s.yaml_key === 'tools');
        const SECTION_KEYS = key === 'info_tools'
            ? new Set(['wikipedia', 'ddg_search', 'pdf_extractor'])
            : new Set(['wol', 'stop_process', 'network_ping', 'network_scan', 'web_capture', 'form_automation', 'upnp_scan']);
        if (toolsSchema && toolsSchema.children) {
            const children = toolsSchema.children.filter(f => SECTION_KEYS.has(f.yaml_key));
            html += renderFields(children, toolsData, 'tools');
        }
        html += '</div>';
        document.getElementById('content').innerHTML = html;
        return;
    }

    // Optimierungen — combines agent.* and circuit_breaker.* fields
    if (key === 'optimizations') {
        html += renderOptimizations();
        html += '</div>';
        document.getElementById('content').innerHTML = html;
        return;
    }

    if (sectionSchema && sectionSchema.children) {
        let schemaChildren = sectionSchema.children;
        if (key === 'agent') {
            schemaChildren = schemaChildren.filter(f => !AGENT_SKIP_KEYS.has(f.yaml_key));
        }
        if (key === 'embeddings') {
            schemaChildren = schemaChildren.filter(f => !EMBEDDINGS_SKIP_KEYS.has(f.yaml_key));
        }
        if (key === 'llm' || key === 'fallback_llm') {
            schemaChildren = schemaChildren.filter(f => !LLM_SKIP_KEYS.has(f.yaml_key));
        }
        if (key === 'whisper') schemaChildren = schemaChildren.filter(f => f.yaml_key !== 'mode');
        if (PROVIDER_MANAGED_SECTIONS.has(key)) {
            schemaChildren = schemaChildren.filter(f => !LLM_SKIP_KEYS.has(f.yaml_key));
        }
        if (key === 'co_agents') {
            schemaChildren = schemaChildren.map(f => {
                if (f.yaml_key === 'llm' && f.children) {
                    return { ...f, children: f.children.filter(c => !LLM_SKIP_KEYS.has(c.yaml_key)) };
                }
                return f;
            });
        }
        if (key === 'tools') {
            schemaChildren = schemaChildren.filter(f => !TOOLS_SKIP_KEYS.has(f.yaml_key));
        }
        if (key === 'docker') {
            schemaChildren = schemaChildren.filter(f => !DOCKER_SKIP_KEYS.has(f.yaml_key));
        }
        html += renderFields(enableFieldFirst(schemaChildren, key, f => f.yaml_key), data, key);
    } else {
        for (const [k, v] of enableFieldFirst(Object.entries(data), key, entry => entry[0])) {
            // Skip keys that belong to other dedicated sections
            if (key === 'agent' && AGENT_SKIP_KEYS.has(k)) continue;
            if (key === 'embeddings' && EMBEDDINGS_SKIP_KEYS.has(k)) continue;
            if ((key === 'llm' || key === 'fallback_llm') && LLM_SKIP_KEYS.has(k)) continue;
            if (key === 'whisper' && k === 'mode') continue;
            if (PROVIDER_MANAGED_SECTIONS.has(key) && LLM_SKIP_KEYS.has(k)) continue;
            if (key === 'docker' && DOCKER_SKIP_KEYS.has(k)) continue;
            if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
                html += '<div class="cfg-group-title cfg-group-title-top">' + formatKey(k) + '</div>';
                for (const [sk, sv] of Object.entries(v)) {
                    if (key === 'co_agents' && k === 'llm' && LLM_SKIP_KEYS.has(sk)) continue;
                    html += renderField(key + '.' + k + '.' + sk, sk, sv, key + '.' + k);
                }
            } else {
                html += renderField(key + '.' + k, k, v, key);
            }
        }
    }

    const integrationActions = window.AuraConfigIntegrationActions;
    if (integrationActions) html += integrationActions.render(key);
    if (key === 'vision') {
        html += cfgStatusBanner.html('mirage-status-banner', 'checking', { detail: t('config.vision.mirage_checking') });
    }

    // MeshCentral connection tester
    if (key === 'meshcentral') {
        await loadModule('providers');
        html += renderMeshCentralTestBlock();
    }

    // Ansible — inject "Generate Token" button block below the token field
    if (key === 'ansible') {
        html += `
        <div class="cfg-action-block" id="ansible-token-block">
            <div class="cfg-action-block-title">⚙️ ${t('config.ansible.generate_token_btn')}</div>
            <div class="pw-u-inline-actions">
                <button id="ansible-gen-token-btn" class="btn btn-primary btn-sm" onclick="ansibleGenerateToken()">
                    🔑 ${t('config.ansible.generate_token_btn')}
                </button>
                <span id="ansible-gen-token-result" class="pw-u-muted"></span>
            </div>
            <div id="ansible-token-preview" class="pw-u-hidden pw-u-mt-8">
                <code id="ansible-token-value" class="pw-u-token-code"></code>
                <button class="btn btn-secondary btn-sm pw-u-mt-6" onclick="ansibleCopyToken()">${t('config.ansible.generate_token_copy')}</button>
                <span id="ansible-copy-feedback" class="pw-u-copy-success"></span>
            </div>
        </div>`;
    }

    if (key === 'personality') {
        html += '<p>' + t('personality_legacy.settings') + '</p><section id="config-personality-dynamics"></section>';
        if (configMigrationNotices.some(path => path.startsWith('personality.inner_voice.error_streak_min'))) html += '<p role="status">' + t('personality_legacy.deprecated') + '</p>';
    }
    if (sectionBlocked) html += '</div>'; // End feature-unavailable-fields
    if (key === 'personality') html += '<section id="config-personality-legacy" class="personality-dynamics"></section>';
    if (key === 'whisper') html += '<section id="nano-asr-panel" class="cfg-card"></section>';
    if (key === 'notifications') html += '<section id="config-mail-receipts" class="cfg-card"></section>';
    html += '</div>';

    document.getElementById('content').innerHTML = html;

    if (key === 'personality') {
        window.AuraPersonalityDynamics.load(document.getElementById('config-personality-dynamics'));
        window.AuraPersonalityDynamics.loadLegacy(document.getElementById('config-personality-legacy'));
    }
    _initArrayChipFields();
    if (integrationActions) integrationActions.bind(key);
    if (key === 'notifications') {
        const receiptsRoot = document.getElementById('config-mail-receipts');
        try {
            if (receiptsRoot?.isConnected) window.mountMailReceiptsCard(receiptsRoot);
        } catch (error) {
            if (receiptsRoot?.isConnected) receiptsRoot.textContent = t('config.mail_receipts.error');
        }
    }
    if (key === 'vision') mirageCheckStatus();
    if (key === 'whisper') {
        const panel = document.getElementById('nano-asr-panel');
        await loadModule('local_asr');
        if (panel?.isConnected) await window.mountLocalASR(panel);
    }

    // ── Embeddings: multimodal_format visibility depends on multimodal toggle ──
    if (key === 'embeddings') {
        _embeddingsBindMultimodal();
        applyManagedDockerGuards('embeddings');
        bindEmbeddingsRuntimeActions();
        refreshEmbeddingsRuntimeStatus();
    }
}

/** Wire the multimodal toggle to show/hide the format selector. */
function _embeddingsBindMultimodal() {
    const toggle = document.querySelector('[data-path="embeddings.multimodal"]');
    const formatEl = document.querySelector('[data-path="embeddings.multimodal_format"]');
    const providerEl = document.querySelector('[data-path="embeddings.provider"]');
    if (!toggle || !formatEl) return;
    const formatField = formatEl.closest('.field-group');
    if (!formatField) return;

    function sync() {
        const localGranite = providerEl && providerEl.value === 'local-granite';
        if (localGranite) {
            // Avoid writing the observed class attribute when the toggle is
            // already off. Repeated no-op writes can retrigger the observer
            // indefinitely in Chromium.
            if (toggle.classList.contains('on')) {
                toggle.classList.remove('on');
            }
            if (toggle.nextElementSibling) {
                toggle.nextElementSibling.textContent = t('config.toggle.inactive');
            }
        }
        toggle.dataset.disabled = localGranite ? 'true' : 'false';
        toggle.classList.toggle('cfg-toggle-disabled', localGranite);
        toggle.setAttribute('aria-disabled', localGranite ? 'true' : 'false');
        toggle.title = localGranite ? t('config.embeddings.text_only') : '';
        formatField.style.display = !localGranite && toggle.classList.contains('on') ? '' : 'none';
        syncEmbeddingsRuntimeVisibility(localGranite);
    }
    sync();

    // Observe class changes on the toggle to react to toggleBool()
    new MutationObserver(sync).observe(toggle, { attributes: true, attributeFilter: ['class'] });
    if (providerEl) providerEl.addEventListener('change', sync);
}

function syncEmbeddingsRuntimeVisibility(localGranite) {
    const runtimeCard = document.getElementById('emb-local-runtime-card');
    if (!runtimeCard) return;
    runtimeCard.classList.toggle('is-hidden', !localGranite);
    runtimeCard.setAttribute('aria-hidden', localGranite ? 'false' : 'true');
}

let embeddingsRuntimeRefreshTimer = 0;

function mirageCheckStatus() {
    return cfgStatusBanner.check('mirage-status-banner', () => fetch('/api/mirage/status'), body => {
        if (body.status === 'disabled') return { state: 'off', detail: t('config.vision.mirage_disabled') };
        if (body.status === 'running') return { state: 'connected', detail: t('config.vision.mirage_running') + (body.backend ? ' (' + body.backend + ')' : '') };
        if (body.status === 'starting') return { state: 'degraded', detail: t('config.vision.mirage_starting') };
        return { state: 'error', detail: t('config.vision.mirage_unavailable') };
    }, { checkingDetail: t('config.vision.mirage_checking') });
}

async function refreshOllamaEmbeddingStatus() {
    const element = document.getElementById('ollama-embedding-status');
    if (!element || !(configData.embeddings || {}).local_ollama?.enabled) return;
    try {
        const response = await fetch('/api/ollama/managed/status?embeddings=1', {signal: AbortSignal.timeout(10000)});
        const data = await response.json();
        if (!element.isConnected) return;
        if (!response.ok) throw new Error(t('config.ollama.managed_status_error'));
        const op = (data.operations || []).sort((a,b) => new Date(b.updated) - new Date(a.updated))[0];
        const models = Object.entries(op?.models || {}).map(([model,state]) => model + ': ' + t('config.ollama.state_' + state));
        element.textContent = op ? [t('config.ollama.state_' + op.state), ...models].join(' · ') + (op.error ? ': ' + op.error : '') : t('config.ollama.container_unverified');
        if (op && !['ready','failed','cancelled','unknown','stopped'].includes(op.state)) {
            setTimeout(() => { if (element.isConnected) refreshOllamaEmbeddingStatus(); }, 2000);
        }
    } catch (error) { if (element.isConnected) element.textContent = t('config.ollama.managed_status_error'); }
}

function renderEmbeddingsRuntimeBlock() {
    const localGranite = (configData.embeddings || {}).provider === 'local-granite';
    return `<section id="emb-local-runtime-card" class="emb-runtime-card${localGranite ? '' : ' is-hidden'}"
            aria-labelledby="emb-runtime-title" aria-hidden="${localGranite ? 'false' : 'true'}">
        <div class="emb-runtime-header">
            <div>
                <div class="emb-runtime-eyebrow">${t('config.embeddings.runtime_eyebrow')}</div>
                <h3 id="emb-runtime-title">${t('config.embeddings.runtime_title')}</h3>
            </div>
            <span id="emb-runtime-state" class="emb-runtime-state">${t('config.embeddings.status_loading')}</span>
        </div>
        <div id="emb-runtime-progress" class="emb-runtime-progress is-hidden" role="status" aria-live="polite">
            <div class="emb-runtime-progress-track"><span id="emb-runtime-progress-bar"></span></div>
            <span id="emb-runtime-progress-label"></span>
        </div>
        <dl class="emb-runtime-grid">
            <div><dt>${t('config.embeddings.status_model')}</dt><dd id="emb-runtime-model">—</dd></div>
            <div><dt>${t('config.embeddings.status_runtime')}</dt><dd id="emb-runtime-engine">—</dd></div>
            <div><dt>${t('config.embeddings.status_backend')}</dt><dd id="emb-runtime-backend">—</dd></div>
            <div><dt>${t('config.embeddings.status_gpu')}</dt><dd id="emb-runtime-gpu">—</dd></div>
        </dl>
        <div id="emb-runtime-detail" class="emb-runtime-detail" aria-live="polite"></div>
        <div id="emb-runtime-benchmarks" class="emb-runtime-benchmarks"></div>
        <div class="pw-u-inline-actions emb-runtime-actions">
            <button id="embedding-runtime-benchmark-btn" type="button" class="btn btn-secondary btn-sm">${t('config.embeddings.benchmark_action')}</button>
        </div>
    </section>
    <div id="ollama-embedding-status" class="emb-runtime-detail" role="status" aria-live="polite"></div>
    <div id="emb-index-status" class="emb-runtime-detail" role="status" aria-live="polite"></div>
    <div class="pw-u-inline-actions emb-runtime-actions">
        <button id="embedding-runtime-test-btn" type="button" class="btn btn-primary btn-sm">${t('config.embeddings.test_action')}</button>
        <span id="embedding-runtime-action-result" class="pw-u-muted" aria-live="polite"></span>
    </div>`;
}

function bindEmbeddingsRuntimeActions() {
    refreshOllamaEmbeddingStatus();
    const actions = window.AuraConfigActions;
    if (!actions) return;
    actions.register('embedding-runtime-test', {
        elementId: 'embedding-runtime-test-btn',
        requiresSaved: true,
        run: testActiveEmbeddingRuntime
    });
    actions.register('embedding-runtime-benchmark', {
        elementId: 'embedding-runtime-benchmark-btn',
        requiresSaved: true,
        run: benchmarkActiveEmbeddingRuntime
    });
}

async function testActiveEmbeddingRuntime() {
    const result = document.getElementById('embedding-runtime-action-result');
    if (result) result.textContent = t('config.embeddings.test_running');
    try {
        const response = await fetch('/api/embeddings/test', { method: 'POST' });
        const data = await response.json();
        if (result) result.textContent = data.message || (response.ok ? t('config.embeddings.test_ok') : t('config.embeddings.test_failed'));
        await refreshEmbeddingsRuntimeStatus();
    } catch (error) {
        if (result) result.textContent = t('config.common.network_error') + ': ' + error.message;
    }
}

async function benchmarkActiveEmbeddingRuntime() {
    const result = document.getElementById('embedding-runtime-action-result');
    if (result) result.textContent = t('config.embeddings.benchmark_running');
    try {
        const response = await fetch('/api/embeddings/benchmark', { method: 'POST' });
        const data = await response.json();
        if (result) result.textContent = response.ok ? t('config.embeddings.benchmark_ok') : (data.message || t('config.embeddings.benchmark_failed'));
        await refreshEmbeddingsRuntimeStatus();
    } catch (error) {
        if (result) result.textContent = t('config.common.network_error') + ': ' + error.message;
    }
}

async function refreshEmbeddingsRuntimeStatus() {
    window.clearTimeout(embeddingsRuntimeRefreshTimer);
    const stateElement = document.getElementById('emb-runtime-state');
    if (!stateElement) return;
    try {
        const response = await fetch('/api/embeddings/status');
        if (!response.ok) throw new Error(await response.text());
        const status = await response.json();
        renderEmbeddingsRuntimeStatus(status);
        if (status.state === 'setting_up' || status.state === 'benchmarking' || (Number(status.index_pending) > 0 && !Number(status.index_blocked) && !status.index_error)) {
            embeddingsRuntimeRefreshTimer = window.setTimeout(refreshEmbeddingsRuntimeStatus, 1000);
        }
    } catch (error) {
        stateElement.textContent = t('config.embeddings.status_unavailable');
        stateElement.dataset.state = 'error';
        const detail = document.getElementById('emb-runtime-detail');
        if (detail) detail.textContent = error.message;
    }
}

function renderEmbeddingsRuntimeStatus(status) {
    const indexStatus = document.getElementById('emb-index-status');
    if (indexStatus) {
        const messages = [];
        if (Number(status.index_pending) > 0) messages.push(t('config.embeddings.index_pending').replace('{count}', String(Number(status.index_pending))));
        if (Number(status.index_blocked) > 0) messages.push(t('config.embeddings.index_blocked').replace('{count}', String(Number(status.index_blocked))));
        if (status.index_error && !Number(status.index_blocked)) messages.push(t('config.embeddings.index_error'));
        indexStatus.textContent = messages.join(' ');
        indexStatus.classList.toggle('is-error', !!status.index_error || Number(status.index_blocked) > 0);
    }
    const localRuntime = status.provider === 'local-granite';
    const providerElement = document.querySelector('[data-path="embeddings.provider"]');
    const localSelected = providerElement
        ? providerElement.value === 'local-granite'
        : (configData.embeddings || {}).provider === 'local-granite';
    syncEmbeddingsRuntimeVisibility(localRuntime && localSelected);
    if (!localRuntime || !localSelected) return;

    const setText = (id, value) => {
        const element = document.getElementById(id);
        if (element) element.textContent = value || '—';
    };
    const stateElement = document.getElementById('emb-runtime-state');
    if (stateElement) {
        stateElement.textContent = t('config.embeddings.state_' + String(status.state || 'unavailable'));
        stateElement.dataset.state = status.state || 'unavailable';
    }
    setText('emb-runtime-model', status.model_id);
    setText('emb-runtime-engine', [status.runtime, status.runtime_build].filter(Boolean).join(' '));
    setText('emb-runtime-backend', status.backend);
    setText('emb-runtime-gpu', status.gpu
        ? (status.gpu_verified ? t('config.embeddings.gpu_verified') : t('config.embeddings.gpu_unverified'))
        : t('config.embeddings.cpu_active'));

    const progress = document.getElementById('emb-runtime-progress');
    const progressBar = document.getElementById('emb-runtime-progress-bar');
    const progressLabel = document.getElementById('emb-runtime-progress-label');
    const download = status.download || {};
    const showProgress = Number(download.total) > 0 && Number(download.downloaded) < Number(download.total);
    if (progress) progress.classList.toggle('is-hidden', !showProgress);
    if (progressBar) progressBar.style.width = Math.max(0, Math.min(100, Number(download.percent) || 0)) + '%';
    if (progressLabel) progressLabel.textContent = showProgress
        ? `${download.asset || ''} · ${(Number(download.percent) || 0).toFixed(1)}%`
        : '';

    const detail = document.getElementById('emb-runtime-detail');
    if (detail) {
        detail.textContent = status.error || status.fallback_reason || '';
        detail.classList.toggle('is-error', !!status.error);
    }
    const benchmarks = document.getElementById('emb-runtime-benchmarks');
    if (benchmarks) {
        const rows = Array.isArray(status.benchmark) ? status.benchmark : [];
        benchmarks.innerHTML = rows.length ? `<div class="emb-runtime-benchmark-title">${t('config.embeddings.benchmark_results')}</div>
            <div class="emb-runtime-benchmark-list">${rows.map(row => {
                const outcome = row.skipped ? t('config.embeddings.result_skipped') : (row.valid ? t('config.embeddings.result_valid') : t('config.embeddings.result_failed'));
                const latency = row.latency_ms ? ` · ${Number(row.latency_ms).toFixed(1)} ms` : '';
                return `<div><span>${escapeHtml(row.candidate || '')}</span><span>${escapeHtml(outcome + latency)}</span></div>`;
            }).join('')}</div>` : '';
    }
    const benchmarkButton = document.getElementById('embedding-runtime-benchmark-btn');
    if (benchmarkButton) {
        benchmarkButton.classList.remove('is-hidden');
    }
}

window.addEventListener('cfg:section-leave', () => {
    window.clearTimeout(embeddingsRuntimeRefreshTimer);
});

function _initArrayChipFields() {
    document.querySelectorAll('.cfg-array-chips').forEach((wrap) => {
        const hidden = wrap.querySelector('input[data-path]');
        const row = wrap.querySelector('.cfg-chip-row');
        const input = wrap.querySelector('.cfg-chip-input');
        const addBtn = wrap.querySelector('.cfg-chip-add-btn');
        if (!hidden || !row || !input || !addBtn) return;

        function parse() {
            return (hidden.value || '').split(',').map(s => s.trim()).filter(Boolean);
        }

        function set(values) {
            hidden.value = values.join(', ');
            markDirty();
        }

        function render() {
            const values = parse();
            row.innerHTML = values.map(v => {
                const safe = escapeHtml(v);
                return `<span class="cfg-chip" data-chip="${escapeAttr(v)}">${safe}<button type="button" class="cfg-chip-x" data-chip-x="${escapeAttr(v)}" title="${t('config.field.remove')}">✕</button></span>`;
            }).join('');
        }

        function addCurrent() {
            const v = (input.value || '').trim();
            if (!v) return;
            const values = parse();
            const norm = v.toLowerCase();
            if (!values.some(x => x.toLowerCase() === norm)) {
                values.push(v);
                set(values);
            }
            input.value = '';
            render();
        }

        addBtn.addEventListener('click', addCurrent);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                addCurrent();
            }
        });

        wrap.addEventListener('click', (e) => {
            const btn = e.target.closest('.cfg-chip-x');
            if (!btn) return;
            const v = btn.dataset.chipX;
            if (!v) return;
            const values = parse().filter(x => x !== v);
            set(values);
            render();
        });

        render();
    });
}


// The section's enable switch is the first control (E5). Its path comes from the catalog's
// sectionStatePaths (default <section>.enabled); the rest keeps its order.
function enableFieldFirst(items, sectionKey, keyOf) {
    const entry = (window.AuraConfigCatalog?.sectionStatePaths || {})[sectionKey] || {};
    const path = (entry.on && entry.on[0]) || sectionKey + '.enabled';
    if (!path.startsWith(sectionKey + '.') || path.indexOf('.', sectionKey.length + 1) !== -1) return items;
    const name = path.slice(sectionKey.length + 1);
    const at = items.findIndex(item => keyOf(item) === name);
    if (at <= 0) return items;
    return [items[at], ...items.slice(0, at), ...items.slice(at + 1)];
}

function renderFields(fields, data, parentPath) {
    let html = '';
    for (const field of fields) {
        const val = data[field.yaml_key];
        const fullPath = parentPath + '.' + field.yaml_key;

        if (field.type === 'object' && field.children) {
            // Use translated group title if available, otherwise fall back to formatKey
            const titleKey = 'config.group_title.' + fullPath;
            const groupTitle = (typeof I18N !== 'undefined' && I18N[titleKey]) ? I18N[titleKey] : formatKey(field.yaml_key);
            html += '<div class="cfg-group-title cfg-group-title-underlined">' + groupTitle + '</div>';
            html += renderFields(field.children, val || {}, fullPath);
        } else {
            html += renderField(fullPath, field.yaml_key, val, parentPath, field);
        }
    }
    return html;
}

function configStatusRetryButtonHTML(kind) {
    return '<button type="button" class="btn btn-secondary btn-sm" data-config-status-retry="' + escapeAttr(kind) + '">' + escapeHtml(t('config.refresh.retry')) + '</button>';
}

function runtimeUnknownBannerHTML() {
    return '<div class="feature-unavailable-banner fub-blocked" role="status"><span class="fub-icon">⚠️</span><span>'
        + escapeHtml(t('config.runtime_status_unavailable')) + '</span> ' + configStatusRetryButtonHTML('runtime') + '</div>';
}

/**
 * Returns a feature-unavailable banner HTML if the given feature key is unavailable.
 * featureKey: key from runtimeData.features (e.g. 'docker', 'sandbox', 'firewall')
 * options.blocked: if true, uses a stronger (red) styling
 * Returns the unknown-runtime banner (with retry) while /api/runtime has not loaded,
 * and an empty string if the feature is available or not reported.
 */
function featureUnavailableBanner(featureKey, options) {
    if (!runtimeLoaded) return runtimeUnknownBannerHTML();
    const fa = (runtimeData.features || {})[featureKey];
    if (!fa || fa.available) return '';
    const blocked = options && options.blocked;
    return unavailableReasonBanner(fa.reason || t('config.feature_unavailable'), { blocked });
}

/** Lock reason for a SECTION_FEATURE_MAP section: known unavailability or unknown runtime state. */
function sectionLockReason(sectionKey) {
    const reason = sectionBlockedReason(sectionKey);
    if (reason) return reason;
    if (!runtimeLoaded && SECTION_FEATURE_MAP[sectionKey] && shouldBlockUnavailableSection(sectionKey)) {
        return t('config.runtime_status_unavailable');
    }
    return '';
}

let configStatusRetryInstalled = false;

function installConfigStatusRetry() {
    if (configStatusRetryInstalled) return;
    configStatusRetryInstalled = true;
    document.addEventListener('click', async event => {
        const button = event.target && event.target.closest ? event.target.closest('[data-config-status-retry]') : null;
        if (!button || button.disabled) return;
        event.preventDefault();
        button.disabled = true;
        const kind = button.dataset.configStatusRetry;
        const ok = kind === 'vault' ? await refreshVaultStatus() : await loadRuntimeData();
        if (ok === null) return;
        if (!ok) {
            if (button.isConnected) button.disabled = false;
            return;
        }
        if (kind === 'runtime') buildSidebar();
        if (window.AuraConfigState && window.AuraConfigState.isDirty()) {
            // Never re-render over unsaved edits; the section shows the known state when reopened.
            const banner = button.closest('.feature-unavailable-banner, .cfg-master-key-note');
            if (banner) banner.remove();
            return;
        }
        await selectSection(activeSection, { scrollBehavior: 'auto' });
    });
}

function sectionBlockedReason(sectionKey) {
    const featureKey = SECTION_FEATURE_MAP[sectionKey];
    if (!featureKey) return '';
    const fa = (runtimeData.features || {})[featureKey];
    if (!fa || fa.available) return '';
    return fa.reason || t('config.feature_unavailable');
}

function shouldBlockUnavailableSection(sectionKey) {
    return !NON_BLOCKING_UNAVAILABLE_SECTIONS.has(sectionKey);
}

function unavailableReasonBanner(reason, options) {
    if (!reason) return '';
    const blocked = options && options.blocked;
    const cls = blocked ? 'feature-unavailable-banner fub-blocked' : 'feature-unavailable-banner';
    const icon = blocked ? '🚫' : '⚠️';
    return '<div class="' + cls + '"><span class="fub-icon">' + icon + '</span><span>' + escapeHtml(reason) + '</span></div>';
}

function managedDockerUnavailableReason() {
    const dockerCfg = configData.docker || {};
    if (dockerCfg.enabled !== true) {
        return t('config.docker.managed_disabled_reason');
    }
    if (dockerCfg.readonly === true) return t('config.ollama.docker_readonly');
    const dockerFeature = (runtimeData.features || {}).docker;
    if (dockerFeature && dockerFeature.available === false) {
        return dockerFeature.reason || t('config.docker.socket_missing_reason');
    }
    return '';
}

function applyManagedDockerToggleGuard(fullPath, reason) {
    if (!reason) return;
    const toggle = document.querySelector('[data-path="' + fullPath + '"]');
    if (!toggle) return;

    const group = toggle.closest('.field-group');
    if (group && !group.previousElementSibling?.classList?.contains('managed-docker-unavailable-banner')) {
        const wrapper = document.createElement('div');
        wrapper.className = 'managed-docker-unavailable-banner';
        wrapper.innerHTML = unavailableReasonBanner(reason, { blocked: true });
        group.parentNode.insertBefore(wrapper, group);
    }

    if (toggle.classList.contains('on')) {
        return;
    }
    toggle.classList.add('cfg-toggle-disabled');
    toggle.removeAttribute('onclick');
    toggle.setAttribute('title', reason);
    syncToggleA11y(toggle);
}

function applyManagedDockerGuards(sectionKey) {
    const reason = managedDockerUnavailableReason();
    if (!reason) return;
    if (sectionKey === 'embeddings') {
        applyManagedDockerToggleGuard('embeddings.local_ollama.enabled', reason);
    }
    if (sectionKey === 'ollama') {
        applyManagedDockerToggleGuard('ollama.managed_instance.enabled', reason);
    }
}

/** Returns true if AuraGo is running inside a Docker container. */
function isDockerRuntime() {
    return !!(runtimeData.runtime && runtimeData.runtime.is_docker);
}

/** Returns 'personalities' or 'providers' for dynamic dropdown fields, else ''. */
function cfgChoiceSource(help) {
    if (!help) return '';
    if (help.personalities_ref) return 'personalities';
    if (help.provider_ref) return 'providers';
    return '';
}

function cfgChoiceLoaded(source) {
    return source === 'personalities' ? personalitiesLoaded : providersLoaded;
}

function configProviderIsDecisionsOnly(provider) {
    return String(provider && provider.usage || '').trim().toLowerCase() === 'decisions';
}

function configGeneralProviders(providers = providersCache) {
    return (Array.isArray(providers) ? providers : []).filter(provider => !configProviderIsDecisionsOnly(provider));
}

/** Keeps a saved provider reference visible when that provider is no longer eligible here. */
function configPreservedProviderOptionHTML(selected, eligibleProviders) {
    const id = String(selected || '');
    if (!id || (eligibleProviders || []).some(provider => String(provider.id) === id)) return '';
    const provider = (Array.isArray(providersCache) ? providersCache : []).find(item => String(item.id) === id);
    const name = provider ? String(provider.name || provider.id) : '';
    const unavailable = provider && configProviderIsDecisionsOnly(provider)
        ? t('config.providers.decisions_only_unavailable')
        : t('config.providers.not_available_here');
    const label = provider ? name + ' — ' + unavailable : t('config.field.option_missing', { value: id });
    return '<option value="' + escapeAttr(id) + '" selected data-config-choice-preserved>' + escapeHtml(label) + '</option>';
}

/** Fixed and loaded options of a dynamic dropdown, in display order. help.empty_label_key names the empty provider option. */
function cfgChoiceOptions(source, help) {
    const options = [];
    if (source === 'personalities') {
        options.push({ value: '', label: t('config.field.no_personality') });
        personalitiesCache.forEach(p => options.push({ value: String(p.name), label: String(p.name) }));
        return options;
    }
    if (!help.allow_disabled) options.push({ value: '', label: help.empty_label_key ? t(help.empty_label_key) : t('config.field.no_provider') });
    if (Array.isArray(help.builtin_options)) {
        help.builtin_options.forEach(option => options.push({
            value: String(option),
            label: option === 'local-granite' ? t('config.embeddings.provider_local') : String(option)
        }));
    }
    configGeneralProviders().forEach(p => {
        const displayName = p.name || p.id;
        const badge = p.type ? (' [' + p.type + ']') : '';
        const modelHint = p.model ? (' — ' + p.model) : '';
        options.push({ value: String(p.id), label: displayName + badge + modelHint });
    });
    if (help.allow_disabled) options.push({ value: 'disabled', label: cfgFieldOptionLabel('disabled') });
    return options;
}

/** Option markup; a non-empty saved value without a matching option stays selected. */
function cfgChoiceOptionsHTML(source, help, value) {
    const current = value == null ? '' : String(value);
    const options = cfgChoiceOptions(source, help || {});
    let html = '';
    if (current && !options.some(option => option.value === current)) {
        const provider = source === 'providers' && (Array.isArray(providersCache) ? providersCache : []).find(item => String(item.id) === current);
        if (provider && configProviderIsDecisionsOnly(provider)) {
            html += configPreservedProviderOptionHTML(current, options.map(option => ({ id: option.value })));
        } else {
            const key = cfgChoiceLoaded(source) ? 'config.field.option_missing' : 'config.field.option_list_unavailable';
            html += '<option value="' + escapeAttr(current) + '" selected data-config-choice-preserved>' + escapeHtml(t(key, { value: current })) + '</option>';
        }
    }
    options.forEach(option => {
        const selected = option.value === current ? ' selected' : '';
        html += '<option value="' + escapeAttr(option.value) + '"' + selected + '>' + escapeHtml(option.label) + '</option>';
    });
    return html;
}

function cfgChoiceHintHTML(source) {
    if (cfgChoiceLoaded(source)) return '';
    return '<div class="field-help cfg-choice-unavailable" role="status" data-config-choice-hint="' + source + '">'
        + escapeHtml(t('config.field.list_unavailable_hint'))
        + ' <button type="button" class="btn btn-secondary btn-sm" data-config-choice-retry="' + source + '">'
        + escapeHtml(t('config.refresh.retry')) + '</button></div>';
}

/** Rebuilds every rendered dropdown of one source in place, keeping its current (draft) value. */
function refreshConfigChoiceSelects(source) {
    document.querySelectorAll('select[data-config-choice="' + source + '"]').forEach(select => {
        const value = select.value;
        select.innerHTML = cfgChoiceOptionsHTML(source, helpTexts[select.dataset.path] || {}, value);
        select.value = value;
    });
    if (cfgChoiceLoaded(source)) {
        document.querySelectorAll('[data-config-choice-hint="' + source + '"]').forEach(hint => hint.remove());
    }
}

async function retryConfigChoiceLists(source) {
    const result = source === 'personalities' ? await loadConfigPersonalities() : await loadProviders();
    if (result === null || (source === 'providers' && providersLoadRedirected)) return;
    refreshConfigChoiceSelects(source);
}

let configChoiceRetryInstalled = false;

function installConfigChoiceRetry() {
    if (configChoiceRetryInstalled) return;
    configChoiceRetryInstalled = true;
    document.addEventListener('click', event => {
        const button = event.target && event.target.closest ? event.target.closest('[data-config-choice-retry]') : null;
        if (!button || button.disabled) return;
        event.preventDefault();
        button.disabled = true;
        retryConfigChoiceLists(button.dataset.configChoiceRetry).finally(() => {
            if (button.isConnected) button.disabled = false;
        });
    });
}

// Array fields whose elements are objects (edited as JSON) even when currently empty.
const CFG_OBJECT_ARRAY_PATHS = new Set([
    'agent.action_policy.allow', 'agent.action_policy.deny',
    'webhooks.outgoing', 'indexing.directories', 'mcp.servers', 'mcp.secrets',
    'a2a.server.skills', 'a2a.client.remote_agents'
]);

function renderField(fullPath, key, value, parentPath, fieldSchema) {
    // Special: server.master_key — locked when vault exists, editable when no vault
    if (fullPath === 'server.master_key') {
        const help = helpTexts[fullPath];
        const helpText = help ? (help[lang] || help['en'] || '') : '';
        let h = '<div class="field-group">';
        h += '<div class="field-label">' + t('config.server.master_key_label') + ' <span class="cfg-sensitive-icon">🔒</span></div>';
        if (helpText) h += '<div class="field-help">' + helpText + '</div>';
        if (vaultState === 'unknown') {
            h += '<div class="password-wrap">';
            h += '<input class="field-input cfg-master-key-locked-input" type="password" value="" disabled aria-describedby="cfg-master-key-status">';
            h += '</div>';
            h += '<div class="cfg-master-key-note cfg-master-key-note-warning" id="cfg-master-key-status" role="status">⚠️ ' + escapeHtml(t('config.secrets.vault_status_unknown')) + ' ' + configStatusRetryButtonHTML('vault') + '</div>';
        } else if (vaultExists) {
            h += '<div class="password-wrap">';
            h += '<input class="field-input cfg-master-key-locked-input" type="password" value="\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022" disabled>';
            h += '<button type="button" class="password-toggle cfg-master-key-delete-btn" title="' + t('config.master_key.vault_delete_tooltip') + '" onclick="vaultDeletePrompt()">🗑️</button>';
            h += '</div>';
            h += '<div class="cfg-master-key-note">🔐 ' + t('config.master_key.vault_exists') + '</div>';
        } else {
            h += '<div class="password-wrap">';
            h += '<input class="field-input" type="password" data-path="server.master_key" value="" placeholder="' + t('config.master_key.placeholder') + '"' + cfgNoAutofillAttrs(true) + '>';
            h += '<button type="button" class="password-toggle" data-visible="false" onclick="togglePassword(this)">' + EYE_OPEN_SVG + '</button>';
            h += '</div>';
            h += '<div class="cfg-master-key-note cfg-master-key-note-warning">⚠️ ' + t('config.master_key.no_vault') + '</div>';
        }
        h += '</div>';
        return h;
    }

    const helpKey = fullPath;
    // Generic readonly toggles use the schema key 'readonly'; help keys are spelled 'read_only'.
    const help = helpTexts[helpKey] || (helpKey.endsWith('.readonly') ? helpTexts[helpKey.slice(0, -'.readonly'.length) + '.read_only'] : undefined);
    const helpText = help ? (help[lang] || help['en'] || '') : '';
    const helpOptions = help ? help.options : null;
    const isSensitive = fieldSchema?.sensitive || SENSITIVE_KEYS.includes(key);
    const fieldType = fieldSchema?.type || guessType(value);
    const learningMode = ['agent.auto_learning.mode', 'agent.importance_scoring.mode'].includes(fullPath);
    const learningModeValue = value == null || value === '' ? 'active' : String(value);
    const learningModeLabelId = 'cfg-mode-label-' + fullPath.replace(/[^a-zA-Z0-9_-]/g, '-');
    const learningModeDescriptionId = learningModeLabelId + '-description';
    const learningModeHelpId = learningModeLabelId + '-default';

    let html = '<div class="field-group">';
    const labelFallback = fieldLabelIsFallback(fullPath);
    html += '<div class="field-label"' + (labelFallback ? ' data-label-fallback="true"' : '')
        + (learningMode ? ' id="' + learningModeLabelId + '"' : '') + '>' + fieldLabelText(fullPath, key);
    if (isSensitive) html += ' <span class="cfg-sensitive-icon">🔒</span>';
    html += '</div>';
    if (helpText) html += '<div class="field-help"' + (learningMode ? ' id="' + learningModeDescriptionId + '"' : '') + '>' + helpText + '</div>';

    if (fieldType === 'bool') {
        const isOn = value === true;
        html += '<div class="toggle-wrap">';
        html += '<div class="toggle' + (isOn ? ' on' : '') + '" data-path="' + fullPath + '" onclick="toggleBool(this)"></div>';
        html += '<span class="toggle-label">' + (isOn ? t('config.toggle.active') : t('config.toggle.inactive')) + '</span>';
        html += '</div>';
    } else if (learningMode) {
        html += '<select class="field-select" data-path="' + fullPath + '" aria-labelledby="' + learningModeLabelId + '" aria-describedby="' + learningModeDescriptionId + ' ' + learningModeHelpId + '">';
        if (learningModeValue !== 'active' && learningModeValue !== 'log_only') {
            html += '<option value="' + escapeAttr(learningModeValue) + '" selected>' + escapeHtml(learningModeValue) + '</option>';
        }
        html += '<option value="active"' + (learningModeValue === 'active' ? ' selected' : '') + '>' + escapeHtml(t('config.optimizations.mode_active_label')) + '</option>';
        html += '<option value="log_only"' + (learningModeValue === 'log_only' ? ' selected' : '') + '>' + escapeHtml(t('config.optimizations.mode_log_only_label')) + '</option>';
        html += '</select>';
        html += '<div class="field-help" id="' + learningModeHelpId + '">' + escapeHtml(t('config.optimizations.mode_default_active')) + '</div>';
    } else if (cfgChoiceSource(help)) {
        // Personality/provider dropdown. A saved value that is unknown or whose list
        // failed to load stays selected, so saving never clears it silently.
        const source = cfgChoiceSource(help);
        html += '<select class="field-select" data-path="' + fullPath + '" data-config-choice="' + source + '">';
        html += cfgChoiceOptionsHTML(source, help, value);
        html += '</select>';
        html += cfgChoiceHintHTML(source);
    } else if (helpOptions && Array.isArray(helpOptions)) {
        // Dropdown for fields with predefined options
        const hasCustom = helpOptions.includes(CFG_OPTION_OTHER_CUSTOM);
        const isCustomVal = hasCustom && value && !helpOptions.includes(value) && value !== CFG_OPTION_OTHER_CUSTOM;

        html += '<select class="field-select" data-path="' + fullPath + '" onchange="cfgToggleCustomInput(this)">';
        helpOptions.forEach(opt => {
            const selected = (String(value) === String(opt) || (opt === CFG_OPTION_OTHER_CUSTOM && isCustomVal)) ? ' selected' : '';
            html += '<option value="' + escapeAttr(opt) + '"' + selected + '>' + escapeAttr(cfgFieldOptionLabel(opt)) + '</option>';
        });
        html += '</select>';

        if (hasCustom) {
            const hiddenCls = isCustomVal ? '' : ' is-hidden';
            const customVal = isCustomVal ? value : '';
            html += `<input class="field-input cfg-custom-input${hiddenCls}" type="text" data-custom-for="${fullPath}" value="${escapeAttr(customVal)}" placeholder="${t('config.field.custom_value_placeholder')}"${cfgNoAutofillAttrs(false)} oninput="markDirty(event)">`;
        }
    } else if (isSensitive) {
        const displayVal = cfgSecretValue(value);
        html += '<div class="password-wrap">';
        html += '<input class="field-input" type="password" data-path="' + fullPath + '" value="' + escapeAttr(displayVal) + '" placeholder="' + escapeAttr(cfgSecretPlaceholder(value)) + '"' + cfgNoAutofillAttrs(true) + '>';
        html += '<button type="button" class="password-toggle" data-visible="false" onclick="togglePassword(this)">' + EYE_OPEN_SVG + '</button>';
        html += '</div>';
    } else if (fieldType === 'int' || fieldType === 'float') {
        const step = fieldType === 'float' ? '0.01' : '1';
        // Special handling for agent.core_memory_max_entries: show default 80 if missing/0
        let showValue = value;
        if (fullPath.endsWith('agent.core_memory_max_entries')) {
            showValue = (value === undefined || value === null || value === 0 || value === '') ? 80 : value;
        }
        const numberRule = configValidationRules()[fullPath] || {};
        let numberControl = '<input class="field-input" type="number" step="' + step + '"'
            + (numberRule.min != null ? ' min="' + numberRule.min + '"' : '')
            + (numberRule.max != null ? ' max="' + numberRule.max + '"' : '')
            + ' data-path="' + fullPath + '" value="' + (showValue ?? '') + '"' + cfgNoAutofillAttrs(false) + '>';
        if (numberRule.unit) numberControl = '<div class="cfg-input-unit">' + numberControl + '<span class="cfg-unit">' + escapeHtml(numberRule.unit) + '</span></div>';
        html += numberControl;
    } else if (fieldType === 'array') {
        // budget.models is now managed in Provider settings
        if (fullPath === 'budget.models') {
            html += '<div class="cfg-budget-models-hint">'
                + '💰 ' + t('config.budget.models_moved_hint')
                + '</div>';
        } else {
        if (fullPath === 'llm.multimodal_provider_types_extra') {
            const arr = Array.isArray(value) ? value : (value ? String(value).split(',').map(s => s.trim()).filter(Boolean) : []);
            const joined = arr.join(', ');
            html += `<div class="cfg-array-chips" data-array-path="${escapeAttr(fullPath)}">
                <div class="cfg-chip-row" data-chip-row="1"></div>
                <div class="cfg-chip-input-row">
                    <input class="field-input cfg-chip-input" type="text" placeholder="${t('config.field.placeholder_example')}"${cfgNoAutofillAttrs(false)}>
                    <button type="button" class="btn btn-secondary btn-sm cfg-chip-add-btn" title="${t('config.field.add')}">+</button>
                </div>
                <input class="field-input is-hidden" type="text" data-path="${escapeAttr(fullPath)}" data-type="array" value="${escapeAttr(joined)}"${cfgNoAutofillAttrs(false)}>
            </div>`;
        } else {
            // The schema does not expose the element type, so empty object arrays are listed explicitly.
            const isObjArray = (Array.isArray(value) && value.length > 0 && typeof value[0] === 'object' && value[0] !== null)
                || CFG_OBJECT_ARRAY_PATHS.has(fullPath);
            if (isObjArray) {
                const jsonVal = Array.isArray(value) ? JSON.stringify(value, null, 2) : '[]';
                html += '<textarea class="field-input cfg-json-array-input" data-path="' + fullPath + '" data-type="json" rows="6">' + escapeHtml(jsonVal) + '</textarea>';
                html += '<div class="cfg-json-array-hint">' + t('config.field.json_array_hint') + '</div>';
            } else {
                const arrVal = Array.isArray(value) ? value.join(', ') : (value || '');
                html += '<input class="field-input" type="text" data-path="' + fullPath + '" data-type="array" value="' + escapeAttr(arrVal) + '" placeholder="' + t('config.field.comma_separated') + '"' + cfgNoAutofillAttrs(false) + '>';
            }
        }
        }
    } else {
        html += '<input class="field-input" type="text" data-path="' + fullPath + '" value="' + escapeAttr(value ?? '') + '"' + cfgNoAutofillAttrs(false) + '>';
    }
    html += '</div>';
    return html;
}

function fieldLabelTranslation(fullPath) {
    const leafKey = fullPath.split('.').pop();
    for (const labelKey of ['config.' + fullPath + '_label', 'config.field.' + leafKey + '_label']) {
        const translated = t(labelKey);
        if (typeof translated === 'string' && translated.trim() !== '' && translated !== labelKey && translated !== '-') {
            return translated;
        }
    }
    return '';
}

/** True when the field has no translated label and fieldLabelText falls back to formatKey (marked for the label guard). */
function fieldLabelIsFallback(fullPath) {
    return fieldLabelTranslation(fullPath) === '';
}

function fieldLabelText(fullPath, key) {
    return fieldLabelTranslation(fullPath) || formatKey(key);
}

/** Set a deep value on an object using a dot-separated path, e.g. "tools.web_scraper.enabled". */
function setNestedValue(obj, path, value) {
    const parts = path.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
        if (cur[parts[i]] === undefined || cur[parts[i]] === null || typeof cur[parts[i]] !== 'object') {
            cur[parts[i]] = {};
        }
        cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
}

function toggleBool(el) {
    if (el.dataset.disabled === 'true' || el.getAttribute('aria-disabled') === 'true') return;
    const on = el.classList.toggle('on');
    if (el.nextElementSibling?.classList.contains('toggle-label')) {
        el.nextElementSibling.textContent = on ? t('config.toggle.active') : t('config.toggle.inactive');
    }
    syncToggleA11y(el);
    markDirty();
}

function togglePassword(btn) {
    const input = btn.closest('.password-wrap').querySelector('.field-input');
    input.dataset.cfgSecretInput = 'true';
    const isVisible = btn.dataset.visible === 'true';
    if (isVisible) {
        input.type = 'password';
        btn.innerHTML = EYE_OPEN_SVG;
        btn.dataset.visible = 'false';
    } else {
        input.type = 'text';
        btn.innerHTML = EYE_CLOSED_SVG;
        btn.dataset.visible = 'true';
    }
}

// ── Dirty tracking ──────────────────────────────────
function collectSnapshot() {
    const parts = [];
    document.querySelectorAll('[data-path]').forEach(el => {
        const path = el.dataset.path;
        let val;
        if (el.classList.contains('toggle')) {
            val = el.classList.contains('on') ? 'true' : 'false';
        } else {
            val = el.value;
        }
        parts.push(path + '=' + val);
    });
    return parts.join('|');
}

function clearDirtyBaselineRefreshTimers() {
    dirtyBaselineRefreshTimers.forEach(timer => clearTimeout(timer));
    dirtyBaselineRefreshTimers = [];
}

function refreshDirtyBaselineIfIdle() {
    if (userEditedSinceSnapshot) return;
    // AuraConfigState tracks draft paths independently; never re-baseline over real edits.
    if (window.AuraConfigState && window.AuraConfigState.isDirty()) return;
    initialSnapshot = collectSnapshot();
    setDirty(false);
}

function scheduleDirtyBaselineRefresh(delayMs = DIRTY_BASELINE_REFRESH_DELAY_MS) {
    const timer = setTimeout(() => {
        dirtyBaselineRefreshTimers = dirtyBaselineRefreshTimers.filter(t => t !== timer);
        refreshDirtyBaselineIfIdle();
    }, delayMs);
    dirtyBaselineRefreshTimers.push(timer);
}

function scheduleDirtyBaselineSettling() {
    clearDirtyBaselineRefreshTimers();
    DIRTY_BASELINE_SETTLE_DELAYS_MS.forEach(delay => scheduleDirtyBaselineRefresh(delay));
    const finalDelay = DIRTY_BASELINE_SETTLE_DELAYS_MS[DIRTY_BASELINE_SETTLE_DELAYS_MS.length - 1] || 0;
    const timer = setTimeout(() => {
        dirtyBaselineRefreshTimers = dirtyBaselineRefreshTimers.filter(t => t !== timer);
        if (!userEditedSinceSnapshot) suppressDirtyTracking = false;
    }, finalDelay + 50);
    dirtyBaselineRefreshTimers.push(timer);
}

function resetDirtySnapshot() {
    suppressDirtyTracking = true;
    userEditedSinceSnapshot = false;
    initialSnapshot = collectSnapshot();
    setDirty(false);
    scheduleDirtyBaselineSettling();
}

function closestConfigEditable(target) {
    if (!target || typeof target.closest !== 'function') return null;
    return target.closest('.field-input, .field-select, .field-textarea, .cfg-input, .toggle, [data-path]');
}

function noteConfigEditIntent(event) {
    if (!event || event.isTrusted !== true || !closestConfigEditable(event.target)) return;
    if (event.type === 'keydown' && ['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'Escape'].includes(event.key)) return;
    configEditIntentUntil = Date.now() + CONFIG_EDIT_INTENT_WINDOW_MS;
}

function installConfigEditIntentTracking() {
    if (configEditIntentTrackingInstalled) return;
    configEditIntentTrackingInstalled = true;
    ['beforeinput', 'keydown', 'pointerdown', 'paste', 'drop'].forEach(type => {
        document.addEventListener(type, noteConfigEditIntent, true);
    });
}

/** True for trusted commits that never set inputType (selects, checkboxes, radios, ranges). */
function isTrustedDiscreteControlChange(event) {
    if (!event || (event.type !== 'change' && event.type !== 'input')) return false;
    const el = event.target;
    if (!el || !closestConfigEditable(el)) return false;
    const tag = String(el.tagName || '').toUpperCase();
    if (tag === 'SELECT') return true;
    if (tag === 'INPUT') {
        const type = String(el.type || 'text').toLowerCase();
        return type === 'checkbox' || type === 'radio' || type === 'range' || type === 'file' || type === 'color';
    }
    return false;
}

function isUserInitiatedConfigChange(event) {
    if (!event) return true;
    if (event.isTrusted !== true) return false;
    // Recent pointer/keyboard intent always wins (covers typing during settle windows).
    if (Date.now() <= configEditIntentUntil) return true;
    // Native <select> change events have no inputType. Users often keep the option
    // list open longer than CONFIG_EDIT_INTENT_WINDOW_MS before committing.
    if (isTrustedDiscreteControlChange(event)) return true;
    if (suppressDirtyTracking) return false;
    return !!(event.inputType && event.inputType !== 'insertReplacementText');
}

function getNestedValue(obj, path) {
    if (!obj || !path) return undefined;
    return path.split('.').reduce((cur, part) => (cur && cur[part] !== undefined) ? cur[part] : undefined, obj);
}

function isNumericPathPart(part) {
    return typeof part === 'string' && /^(0|[1-9]\d*)$/.test(part);
}

function buildConfigPatchFromForm() {
    const patch = {};
    const forbidden = new Set(['__proto__', 'constructor', 'prototype']);
    document.querySelectorAll('[data-path]').forEach(el => {
        if (el.type === 'radio' && !el.checked) return;

        const path = el.dataset.path;
        const parts = path.split('.');
        let val;

        if (el.classList.contains('toggle')) {
            val = el.classList.contains('on');
        } else if (el.type === 'number' || el.type === 'range' || el.dataset.type === 'number') {
            val = el.value === '' ? 0 : (el.step && parseFloat(el.step) < 1 ? parseFloat(el.value) : parseInt(el.value));
        } else if (el.dataset.type === 'array') {
            if (path === 'budget.models' || el.value.trim().startsWith('[')) {
                try { val = JSON.parse(el.value); } catch (e) {
                    val = el.value.split(',').map(s => s.trim()).filter(Boolean);
                }
            } else {
                val = el.value.split(',').map(s => s.trim()).filter(Boolean);
            }
        } else if (el.dataset.type === 'array-lines') {
            val = el.value.split('\n').map(s => s.trim()).filter(Boolean);
        } else if (el.dataset.type === 'json') {
            try { val = JSON.parse(el.value); } catch (e) { val = el.value; }
        } else if (el.tagName === 'SELECT' && el.value === CFG_OPTION_OTHER_CUSTOM) {
            const customInput = document.querySelector('[data-custom-for="' + path + '"]');
            val = customInput ? customInput.value.trim() : el.value;
        } else {
            val = el.value;
        }

        let obj = patch;
        for (let i = 0; i < parts.length - 1; i++) {
            const part = parts[i];
            const nextPart = parts[i + 1];
            if (forbidden.has(part)) return; // Prototype pollution guard
            if (Array.isArray(obj)) {
                const idx = parseInt(part, 10);
                if (!Number.isInteger(idx) || idx < 0) return;
                if (!obj[idx]) obj[idx] = isNumericPathPart(nextPart) ? [] : {};
                obj = obj[idx];
                continue;
            }
            if (!obj[part]) obj[part] = isNumericPathPart(nextPart) ? [] : {};
            obj = obj[part];
        }
        const lastKey = parts[parts.length - 1];
        if (forbidden.has(lastKey)) return;
        if (Array.isArray(obj) && isNumericPathPart(lastKey)) {
            obj[parseInt(lastKey, 10)] = val;
        } else {
            obj[lastKey] = val;
        }
    });
    return patch;
}

function embeddingsConfigWillLikelyChange(patch) {
    const nextEmbeddings = patch && patch.embeddings;
    if (!nextEmbeddings) return false;

    const current = configData.embeddings || {};
    const currentGranite = current.local || {};
    const nextGranite = nextEmbeddings.local || {};
    const currentLocal = current.local_ollama || {};
    const nextLocal = nextEmbeddings.local_ollama || {};

    const comparePaths = [
        ['provider', current.provider, nextEmbeddings.provider],
        ['internal_model', current.internal_model, nextEmbeddings.internal_model],
        ['external_url', current.external_url, nextEmbeddings.external_url],
        ['external_model', current.external_model, nextEmbeddings.external_model],
        ['multimodal', current.multimodal, nextEmbeddings.multimodal],
        ['multimodal_format', current.multimodal_format, nextEmbeddings.multimodal_format],
        ['local.backend', currentGranite.backend, nextGranite.backend],
        ['local.context_size', currentGranite.context_size, nextGranite.context_size],
        ['local.batch_size', currentGranite.batch_size, nextGranite.batch_size],
        ['local_ollama.enabled', currentLocal.enabled, nextLocal.enabled],
        ['local_ollama.model', currentLocal.model, nextLocal.model],
        ['local_ollama.container_port', currentLocal.container_port, nextLocal.container_port],
        ['local_ollama.use_host_gpu', currentLocal.use_host_gpu, nextLocal.use_host_gpu],
        ['local_ollama.gpu_backend', currentLocal.gpu_backend, nextLocal.gpu_backend]
    ];

    return comparePaths.some(([, before, after]) => after !== undefined && JSON.stringify(before) !== JSON.stringify(after));
}

function showEmbeddingsResetModal(options = {}) {
    const { postSave = false } = options;
    return new Promise(resolve => {
        const existing = document.getElementById('embeddings-reset-modal');
        if (existing) existing.remove();

        let settled = false;
        function close(result) {
            if (settled) return;
            settled = true;
            resolve(result);
            closeModal('embeddings-reset-modal');
        }

        document.body.insertAdjacentHTML('beforeend', cfgModal({
            id: 'embeddings-reset-modal',
            title: t('config.embeddings.reset_title'),
            size: 'sm',
            body: `<p>${esc(t(postSave ? 'config.embeddings.reset_desc_postsave' : 'config.embeddings.reset_desc'))}</p>
                <ul>
                    <li>${esc(t('config.embeddings.reset_point_vectors'))}</li>
                    <li>${esc(t('config.embeddings.reset_point_rebuild'))}</li>
                    <li>${esc(t('config.embeddings.reset_point_memories'))}</li>
                </ul>`,
            actions: [
                `<button type="button" id="embeddings-reset-cancel" class="btn-secondary">${esc(t('config.embeddings.reset_cancel'))}</button>`,
                `<button type="button" id="embeddings-reset-continue" class="btn-danger">${esc(t('config.embeddings.reset_continue'))}</button>`
            ]
        }));
        const modal = document.getElementById('embeddings-reset-modal');
        modal.querySelector('#embeddings-reset-cancel').addEventListener('click', () => close(false));
        modal.querySelector('#embeddings-reset-continue').addEventListener('click', () => close(true));
        openModal('embeddings-reset-modal', {
            initialFocus: '#embeddings-reset-cancel',
            onClose: () => {
                if (!settled) { settled = true; resolve(false); }
                modal.remove();
            }
        });
    });
}

async function scheduleEmbeddingsReset() {
    const resp = await fetch('/api/embeddings/reset', { method: 'POST' });
    let data = {};
    try { data = await resp.json(); } catch (_) { }
    return { ok: resp.ok, data };
}

function markDirty(event) {
    if (!isUserInitiatedConfigChange(event)) {
        if (!userEditedSinceSnapshot) scheduleDirtyBaselineRefresh();
        return;
    }
    userEditedSinceSnapshot = true;
    suppressDirtyTracking = false;
    clearDirtyBaselineRefreshTimers();
    const dirty = collectSnapshot() !== initialSnapshot;
    setDirty(dirty);
}

function configChangedFieldLabel(path) {
    const control = document.querySelector('[data-path="' + CSS.escape(path) + '"]');
    if (!control) return '';
    const label = control.closest('.field-group')?.querySelector('.field-label')?.textContent ||
        control.getAttribute('aria-label') || (control.labels && control.labels.length ? control.labels[0].textContent : '');
    return String(label).replace(/\s*\*\s*/g, ' ').trim();
}

function setDirty(dirty) {
    const sipDirty = typeof window.sipHasUnsavedChanges === 'function' && window.sipHasUnsavedChanges();
    const telephoneAgentDirty = typeof window.telephoneAgentHasUnsavedChanges === 'function' && window.telephoneAgentHasUnsavedChanges();
    const specialDirty = sipDirty || telephoneAgentDirty;
    if (dirty) {
        // Direct callers (inline onchange, section modules) must pin the draft so
        // delayed baseline refresh timers cannot clear a real user edit.
        userEditedSinceSnapshot = true;
        suppressDirtyTracking = false;
        clearDirtyBaselineRefreshTimers();
        if (window.AuraConfigState) {
            window.AuraConfigState.syncFromDOM();
            dirty = window.AuraConfigState.isDirty() || specialDirty;
        } else {
            dirty = dirty || specialDirty;
        }
    } else if ((window.AuraConfigState && window.AuraConfigState.isDirty()) || specialDirty) {
        // Never hide the save bar while the draft still has changes.
        dirty = true;
        userEditedSinceSnapshot = true;
        clearDirtyBaselineRefreshTimers();
    }
    isDirty = dirty;
    const btn = document.getElementById('btnSave');
    const pill = document.getElementById('changesPill');
    const restartBtn = document.getElementById('cfg-restart-btn');
    const changeCount = document.getElementById('saveChangeCount');
    const validation = document.getElementById('saveValidation');
    const trackedCount = window.AuraConfigState ? window.AuraConfigState.dirtyPaths().length : 0;
    const count = trackedCount + (specialDirty ? 1 : ((!window.AuraConfigState && dirty) ? 1 : 0));
    if (btn) btn.disabled = !dirty || configSaveInFlight;
    if (pill) pill.classList.toggle('visible', dirty);
    if (changeCount) {
        const fieldNames = window.AuraConfigState ? window.AuraConfigState.dirtyPaths().map(configChangedFieldLabel).filter(Boolean) : [];
        const countLabel = count === 1 ? t('config.precision.changed_field') : t('config.precision.changed_fields').replace('{count}', String(count));
        changeCount.textContent = countLabel + (fieldNames.length ? ': ' + fieldNames.join(', ') : '');
        changeCount.classList.toggle('visible', dirty);
    }
    if (validation) {
        validation.textContent = dirty ? t('config.precision.validation_ready') : '';
        validation.className = 'pw-save-validation' + (dirty ? ' visible' : '');
    }
    if (restartBtn) {
        restartBtn.setAttribute('aria-disabled', dirty ? 'true' : 'false');
        restartBtn.title = dirty ? t('config.precision.restart_save_first') : t('config.header.restart_tooltip');
    }
}

function updateSaveDockSection(key) {
    const dock = document.querySelector('.save-bar');
    if (dock) dock.hidden = key === 'overview';
    const element = document.getElementById('saveSection');
    if (!element) return;
    const section = sectionMetadata(key);
    element.textContent = section ? section.label : t('config.precision.overview_title');
}

function updateSaveDockValidation(valid) {
    const element = document.getElementById('saveValidation');
    if (!element) return;
    element.textContent = t(valid ? 'config.precision.validation_valid' : 'config.precision.validation_invalid');
    element.className = 'pw-save-validation visible ' + (valid ? 'is-valid' : 'is-invalid');
}

function clearConfigValidation() {
    document.querySelectorAll('.pw-field-error[data-config-validation]').forEach(element => element.remove());
    document.querySelectorAll('[aria-invalid="true"][data-path], [aria-invalid="true"][data-config-validation]').forEach(element => {
        element.removeAttribute('aria-invalid');
        delete element.dataset.configValidation;
        const describedBy = (element.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && !id.endsWith('-validation'));
        if (describedBy.length) element.setAttribute('aria-describedby', describedBy.join(' '));
        else element.removeAttribute('aria-describedby');
    });
}

// Text of a validation error; {min}/{max} come from the rule that failed.
function configValidationText(error) {
    const translated = t('config.precision.validation_' + error.code);
    const text = translated && translated !== 'config.precision.validation_' + error.code ? translated : error.message;
    const params = error.params || {};
    return String(text).replace(/\{(min|max)\}/g, (match, name) => params[name] != null ? params[name] : match);
}

// Puts the alert below the field (below the unit wrapper for numbers with a unit) and links it
// through aria-describedby next to the existing help id.
function placeConfigFieldError(control, path, text) {
    const id = (control.id || 'cfg-' + (path || '').replace(/[^a-z0-9_-]/gi, '-')) + '-validation';
    let message = document.getElementById(id);
    if (!message) {
        message = document.createElement('div');
        message.id = id;
        message.className = 'pw-field-error';
        message.dataset.configValidation = 'true';
        message.setAttribute('role', 'alert');
        const anchor = control.parentElement && control.parentElement.classList.contains('cfg-input-unit') ? control.parentElement : control;
        anchor.insertAdjacentElement('afterend', message);
    }
    message.textContent = text;
    control.setAttribute('aria-invalid', 'true');
    control.dataset.configValidation = 'true';
    const describedBy = new Set((control.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
    describedBy.add(id);
    control.setAttribute('aria-describedby', Array.from(describedBy).join(' '));
    return message;
}

function clearConfigFieldError(control) {
    document.querySelectorAll('.pw-field-error[data-config-validation]').forEach(message => {
        if ((control.getAttribute('aria-describedby') || '').split(/\s+/).includes(message.id)) message.remove();
    });
    control.removeAttribute('aria-invalid');
    delete control.dataset.configValidation;
    const describedBy = (control.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && !id.endsWith('-validation'));
    if (describedBy.length) control.setAttribute('aria-describedby', describedBy.join(' '));
    else control.removeAttribute('aria-describedby');
}

// Inline validation while editing: on blur/change always, while typing only once an error shows,
// so a half-typed URL is not flagged. Save stays blocked by AuraConfigState.validate().
function validateConfigControlInline(control, eventType) {
    if (!window.AuraConfigState || !control || !control.dataset || !control.dataset.path) return;
    if (!control.matches('input:not([type="checkbox"]):not([type="radio"]), select, textarea')) return;
    const showing = control.dataset.configValidation === 'true';
    if (!showing && !window.AuraConfigState.ruleFor(control.dataset.path)) return;
    if (eventType === 'input' && !showing) return;
    const result = window.AuraConfigState.validateElement(control);
    if (result.valid) clearConfigFieldError(control);
    else placeConfigFieldError(control, control.dataset.path, configValidationText(result.errors[0]));
}

let configInlineValidationInstalled = false;
// Registered after AuraConfigState.bind(document) so the state has taken over the value first.
function installConfigInlineValidation() {
    if (configInlineValidationInstalled) return;
    configInlineValidationInstalled = true;
    document.addEventListener('input', event => validateConfigControlInline(event.target, 'input'));
    document.addEventListener('change', event => validateConfigControlInline(event.target, 'change'));
    document.addEventListener('focusout', event => validateConfigControlInline(event.target, 'blur'));
}

function showConfigValidationErrors(errors) {
    clearConfigValidation();
    let first = null;
    const unshown = [];
    (errors || []).forEach(error => {
        const selector = '[data-path="' + CSS.escape(error.path || '') + '"]';
        const control = error.controlId ? document.getElementById(error.controlId) : document.querySelector(selector);
        const text = configValidationText(error);
        // Hidden or unrendered controls (another section) still need a visible reason.
        if (!control || !control.getClientRects().length) {
            unshown.push((error.path || '') + ': ' + text);
            if (!control) return;
        }
        placeConfigFieldError(control, error.path, text);
        if (!first && control.getClientRects().length) first = control;
    });
    if (unshown.length) showToast(unshown.join('\n'), 'error', 8000);
    if (first) {
        let disclosure = first.closest('details');
        while (disclosure) {
            disclosure.open = true;
            disclosure = disclosure.parentElement?.closest('details');
        }
        first.focus();
        first.scrollIntoView({ block: 'center', behavior: 'auto' });
    }
}

function setConfigSaveBusy(busy) {
    const btn = document.getElementById('btnSave');
    if (btn) btn.disabled = busy || !isDirty;
}

function attachChangeListeners() {
    // Include data-path controls even when modules omit field-* classes (e.g. indexing selects).
    document.querySelectorAll('input[type="password"]').forEach(el => { el.dataset.cfgSecretInput = 'true'; });
    document.querySelectorAll('.field-input, .field-select, .field-textarea, .cfg-input, [data-path]').forEach(el => {
        if (el.closest('#auth-webauthn')) return;
        if (el.dataset.cfgDirtyBound === 'true') return;
        el.dataset.cfgDirtyBound = 'true';
        el.addEventListener('input', markDirty);
        el.addEventListener('change', markDirty);
    });
    enhanceConfigControls();
}

// ── Save ────────────────────────────────────────────
// Status text for a successful PUT /api/config. The server reports stable
// restart reason IDs (restart_reasons); its message and restart_reason labels
// stay English for other API consumers, so the message is never shown here.
function configSaveStatusText(result) {
    if (!result || !result.needs_restart) return t('config.save_bar.saved_applied');
    const ids = Array.isArray(result.restart_reasons) ? result.restart_reasons : [];
    const labels = Array.isArray(result.restart_reason) ? result.restart_reason : [];
    const names = ids.map((id, i) => tOr('config.save_bar.restart_reason.' + id, labels[i] || String(id)));
    if (!names.length) return t('config.save_bar.restart_needed');
    let list = names.join(', ');
    try {
        list = new Intl.ListFormat(document.documentElement.lang || undefined, { type: 'conjunction' }).format(names);
    } catch (_) { /* keep the comma-separated list */ }
    return t('config.save_bar.restart_needed_for', { reasons: list });
}

const CONFIG_SAVE_ERROR_CODES = Object.freeze({
    provider_use_api_providers: 'config.save_bar.provider_use_api_providers',
    tuya_account_in_use: 'config.save_bar.tuya_account_in_use',
    sip_use_dedicated_api: 'config.save_bar.sip_use_dedicated_api',
    storage_switch_required: 'config.save_bar.storage_switch_required',
    workspace_compatibility_unverified: 'config.virtual_computers.workspace_compatibility_unverified',
    control_plane_repair_required: 'config.virtual_computers.gate_setup_not_verified',
    workspace_agent_upgrade_required: 'config.virtual_computers.gate_workspace_upgrade_required'
});

const CONFIG_VIRTUAL_COMPUTERS_GATE_ERRORS = Object.freeze({
    'agent control must be enabled before native applications': 'config.virtual_computers.gate_native_apps_requires_agent_control',
    'virtual_computers must be enabled before agent control': 'config.virtual_computers.gate_agent_control_requires_virtual_computers',
    'tools.virtual_computers must be enabled before agent control': 'config.virtual_computers.gate_agent_control_requires_tool',
    'boringd URL is not configured': 'config.virtual_computers.gate_agent_control_requires_boringd_url'
});

function configSaveErrorText(result) {
    const payload = result && typeof result === 'object' ? result : {};
    if (typeof payload.code === 'string' && Object.hasOwn(CONFIG_SAVE_ERROR_CODES, payload.code)) {
        return t(CONFIG_SAVE_ERROR_CODES[payload.code]);
    }
    if (typeof payload.error === 'string' && Object.hasOwn(CONFIG_VIRTUAL_COMPUTERS_GATE_ERRORS, payload.error)) {
        return t(CONFIG_VIRTUAL_COMPUTERS_GATE_ERRORS[payload.error]);
    }
    if (typeof payload.code === 'string' || typeof payload.error === 'string') {
        return t('config.save_bar.error');
    }
    return typeof payload.message === 'string' && payload.message || t('config.save_bar.error');
}

async function saveConfig() {
    if (configSaveInFlight) return;
    const sipDirty = typeof window.sipHasUnsavedChanges === 'function' && window.sipHasUnsavedChanges();
    const telephoneAgentDirty = typeof window.telephoneAgentHasUnsavedChanges === 'function' && window.telephoneAgentHasUnsavedChanges();
    if (window.AuraConfigState) {
        window.AuraConfigState.syncFromDOM();
        const validation = window.AuraConfigState.validate();
        if (!validation.valid) {
            showConfigValidationErrors(validation.errors);
            updateSaveDockValidation(false);
            return false;
        }
        updateSaveDockValidation(true);
    }
    const configDirty = window.AuraConfigState
        ? window.AuraConfigState.isDirty()
        : (isDirty && collectSnapshot() !== initialSnapshot);
    if (!sipDirty && !telephoneAgentDirty && !configDirty) return true;

    configSaveInFlight = true;
    let saveSucceeded = false;
    const status = document.getElementById('saveStatus');
    setConfigSaveBusy(true);
    status.className = 'save-status';
    status.textContent = t('config.save_bar.saving');

    try {
        if (sipDirty) {
            if (typeof window.sipSaveUnsaved !== 'function' || !await window.sipSaveUnsaved()) {
                const sipStatus = document.getElementById('sip-action-status');
                const detail = (sipStatus && sipStatus.textContent) || t('config.save_bar.error');
                status.className = 'save-status error';
                status.textContent = '✗ ' + detail;
                return false;
            }
            if (!telephoneAgentDirty && !configDirty) {
                status.className = 'save-status success';
                status.textContent = t('config.save_bar.saved');
                saveSucceeded = true;
                return true;
            }
        }
        if (telephoneAgentDirty) {
            if (typeof window.telephoneAgentSaveUnsaved !== 'function' || !await window.telephoneAgentSaveUnsaved()) {
                const telephoneStatus = document.getElementById('telephone-agent-status');
                const detail = (telephoneStatus && telephoneStatus.textContent) || t('config.save_bar.error');
                status.className = 'save-status error';
                status.textContent = '✗ ' + detail;
                return false;
            }
            if (!configDirty) {
                status.className = 'save-status success';
                status.textContent = t('config.save_bar.saved');
                saveSucceeded = true;
                return true;
            }
        }

        clearConfigValidation();
        const patch = window.AuraConfigState ? window.AuraConfigState.buildPatch() : buildConfigPatchFromForm();
        const patchPaths = window.AuraConfigState ? window.AuraConfigState.dirtyPaths() : Object.keys(patch);
        const sentDraft = window.AuraConfigState ? window.AuraConfigState.snapshot().draft : null;
        const sentSnapshot = collectSnapshot();
        const likelyEmbeddingsChange = embeddingsConfigWillLikelyChange(patch);
        let scheduleResetAfterSave = false;

        if (likelyEmbeddingsChange) {
            const wantsReset = await showEmbeddingsResetModal();
            if (!wantsReset) {
                status.className = 'save-status warning';
                status.textContent = '⚠ ' + t('config.embeddings.reset_cancelled');
                setTimeout(() => { status.textContent = ''; }, 5000);
                return false;
            }
            if (!await showConfirm(t('config.embeddings.reset_confirm_final'))) {
                status.className = 'save-status warning';
                status.textContent = '⚠ ' + t('config.embeddings.reset_cancelled');
                setTimeout(() => { status.textContent = ''; }, 5000);
                return false;
            }
            scheduleResetAfterSave = true;
        }

        const resp = await fetch('/api/config', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch)
        });
        const result = await resp.json();
        if (resp.ok) {
            const embeddingsChanged = result.embeddings_changed === true;
            let shouldScheduleResetNow = scheduleResetAfterSave;

            if (embeddingsChanged && !shouldScheduleResetNow) {
                const wantsReset = await showEmbeddingsResetModal({ postSave: true });
                if (wantsReset && await showConfirm(t('config.embeddings.reset_confirm_final'))) {
                    shouldScheduleResetNow = true;
                }
            }

            if (shouldScheduleResetNow) {
                const resetResult = await scheduleEmbeddingsReset();
                if (!resetResult.ok) {
                    status.className = 'save-status error';
                    status.textContent = '✗ ' + (resetResult.data.message || t('config.embeddings.reset_error'));
                    return false;
                }
            }

            if (result.needs_restart) {
                status.className = 'save-status warning';
                status.textContent = '⚠ ' + configSaveStatusText(result);
                rememberConfigRestart(result);
                if (window.AuraConfigSectionState) window.AuraConfigSectionState.rememberRestart(patchPaths, result.server_started_at).catch(() => {});
                appendConfigRestartLink(status);
            } else {
                status.className = 'save-status success';
                status.textContent = configSaveStatusText(result);
            }
            // Refresh config data and reset dirty state
            // Use a retry loop so a briefly-restarting tunnel (e.g. Cloudflare hot-reload)
            // doesn't cause an HTML response to be parsed as JSON.
            // The PUT succeeded. Retain its values if the follow-up read is unavailable.
            if (sentDraft) configData = sentDraft;
            for (let _i = 0; _i < 4; _i++) {
                try {
                    const cfgResp = await fetch('/api/config');
                    if (cfgResp.ok) {
                        const ct = cfgResp.headers.get('content-type') || '';
                        if (ct.includes('json')) {
                            configData = consumeConfigResponse(await cfgResp.json());
                            break;
                        }
                    }
                } catch (_) { /* tunnel restarting, retry */ }
                await new Promise(r => setTimeout(r, 800));
            }
            if (window.AuraConfigState) window.AuraConfigState.commitSent(configData, sentDraft);
            initialSnapshot = sentSnapshot;
            markDirty();
            document.dispatchEvent(new CustomEvent('aurago:config-saved', {
                detail: { result }
            }));
            saveSucceeded = true;
            // Check for security issues introduced by this save
            checkSecurityAfterSave();
            if (shouldScheduleResetNow) {
                status.className = 'save-status warning';
                status.textContent = '⚠ ' + t('config.embeddings.reset_restarting');
                await restartAuraGo(true);
                return true;
            }
            if (embeddingsChanged) {
                status.className = 'save-status warning';
                status.textContent = '⚠ ' + t('config.embeddings.reset_pending_warning');
            }
        } else {
            if (Array.isArray(result.field_errors) && result.field_errors.length) {
                showConfigValidationErrors(result.field_errors);
                updateSaveDockValidation(false);
            }
            status.className = 'save-status error';
            status.textContent = '✗ ' + configSaveErrorText(result);
        }
    } catch (e) {
        status.className = 'save-status error';
        status.textContent = '✗ ' + e.message;
    } finally {
        configSaveInFlight = false;
        setConfigSaveBusy(false);
        if (saveSucceeded && hasUnsavedConfigChanges()) {
            status.className = 'save-status warning';
            status.textContent = t('config.save_bar.unsaved_changes');
        }
    }
    return saveSucceeded;
}

// ── Post-save security check ────────────────────────────────────────────────
// Runs silently after any successful config save. If auto-fixable critical
// security issues are detected, a modal prompts the user to apply them.
async function checkSecurityAfterSave() {
    try {
        const resp = await fetch('/api/security/hints');
        if (!resp.ok) return;
        const data = await resp.json();
        const hints = (data.hints || []);
        const critFixable = hints.filter(h => h.severity === 'critical' && h.auto_fixable);
        if (!critFixable.length) return;
        showSecurityModal(critFixable);
    } catch (_) { /* silent */ }
}

function showSecurityModal(critFixable) {
    // Remove any existing modal first
    const existing = document.getElementById('sec-harden-modal');
    if (existing) existing.remove();

    const ids = critFixable.map(h => h.id);
    const itemsHtml = critFixable.map(h =>
        `<li>${esc(h.title)}</li>`
    ).join('');

    document.body.insertAdjacentHTML('beforeend', cfgModal({
        id: 'sec-harden-modal',
        title: t('config.security.modal.title'),
        size: 'sm',
        body: `<p>${esc(t('config.security.modal.desc'))}</p><ul>${itemsHtml}</ul>`,
        actions: [
            `<button type="button" id="sec-modal-skip" class="btn-secondary">${esc(t('config.security.modal.later'))}</button>`,
            `<button type="button" id="sec-modal-apply" class="btn-save">${esc(t('config.security.modal.apply'))}</button>`
        ]
    }));
    const modal = document.getElementById('sec-harden-modal');
    openModal('sec-harden-modal', { initialFocus: '#sec-modal-skip', onClose: () => modal.remove() });

    modal.querySelector('#sec-modal-skip').addEventListener('click', () => closeModal('sec-harden-modal'));
    modal.querySelector('#sec-modal-apply').addEventListener('click', async () => {
        const applyBtn = modal.querySelector('#sec-modal-apply');
        applyBtn.disabled = true;
        applyBtn.textContent = t('config.security.applying');
        try {
            const resp = await fetch('/api/security/harden', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids })
            });
            closeModal('sec-harden-modal');
            if (resp.ok) {
                // Refresh UI for the currently visible section
                if (typeof renderWebConfigSection === 'function') {
                    const active = document.querySelector('.sidebar-item.active');
                    if (active && active.dataset.key === 'web_config') {
                        selectSection('web_config');
                    }
                }
            }
        } catch (_) { closeModal('sec-harden-modal'); }
    });
}

function setRestartBusy(busy) {
    const restartBtn = document.getElementById('cfg-restart-btn');
    if (restartBtn) restartBtn.disabled = busy;
}

// The server supplies an address only for direct access. Require the request
// origin too, so undeclared TLS-terminating proxies keep their public URL.
let _configRestart = null;

function configRestartTarget() {
    try {
        const state = _configRestart || JSON.parse(sessionStorage.getItem('aurago.config.restart') || 'null');
        if (state?.from === window.location.origin) return state.url;
    } catch (_) { /* private browsing can disable storage */ }
    return window.location.href;
}

function rememberConfigRestart(result) {
    _configRestart = null;
    try { sessionStorage.removeItem('aurago.config.restart'); } catch (_) {}
    if (!result.restart_url || result.restart_from !== window.location.origin) return;
    try {
        const target = new URL(result.restart_url, window.location.href);
        if (!['http:', 'https:'].includes(target.protocol) || target.hostname !== window.location.hostname) return;
        _configRestart = { from: window.location.origin, url: target.href };
        sessionStorage.setItem('aurago.config.restart', JSON.stringify(_configRestart));
    } catch (_) { /* retain the in-memory address when storage is unavailable */ }
}

function appendConfigRestartLink(parent) {
    const url = configRestartTarget();
    const text = document.createElement('span');
    text.textContent = ' ' + t('config.server.restart_address');
    const link = document.createElement('a');
    link.href = url;
    link.textContent = url;
    parent.append(text, document.createTextNode(' '), link);
}

function showRestartScreen(message, description) {
    const screen = document.createElement('div');
    screen.className = 'cfg-restart-screen';
    const spinner = document.createElement('div');
    spinner.className = 'cfg-restart-spinner';
    spinner.textContent = '↻';
    const title = document.createElement('h2');
    title.className = 'cfg-restart-title';
    title.textContent = message || '';
    const desc = document.createElement('p');
    desc.className = 'cfg-restart-desc';
    desc.textContent = description || '';
    screen.append(spinner, title, desc);
    appendConfigRestartLink(desc);
    document.body.replaceChildren(screen);
}

function showRestartDisconnected(message) {
    const node = document.createElement('div');
    node.className = 'cfg-restart-disconnected';
    node.textContent = message || '';
    appendConfigRestartLink(node);
    document.body.replaceChildren(node);
}

async function restartAuraGo(skipConfirm = false) {
    if (restartInFlight) return;
    if (hasUnsavedConfigChanges()) {
        await showAlert(t('config.precision.restart_save_first'));
        return;
    }
    restartInFlight = true;

    try {
        if (!skipConfirm && !await showConfirm(t('config.restart.confirm'))) {
            restartInFlight = false;
            return;
        }
        setRestartBusy(true);
        const resp = await fetch('/api/restart', { method: 'POST' });
        if (resp.ok) {
            const res = await resp.json();
            showRestartScreen(res.message, t('config.restart.reloading'));
            // Wait for server to restart, then reload with retry logic
            scheduleReloadWithRetry(8000);
        } else {
            await showAlert(t('config.restart.error'));
            restartInFlight = false;
            setRestartBusy(false);
        }
    } catch (e) {
        // If the fetch fails immediately, it might be that the server died instantly.
        // We'll still show the reloading screen.
        showRestartDisconnected(t('config.restart.disconnected'));
        scheduleReloadWithRetry(5000);
    }
}

let _reloadRetryTimer = null;
let _reloadRetryCount = 0;
const MAX_RELOAD_RETRIES = 10;

function scheduleReloadWithRetry(delayMs) {
    if (_reloadRetryTimer) return;
    const target = configRestartTarget();
    const changedOrigin = new URL(target, location.href).origin !== location.origin;
    _reloadRetryTimer = setTimeout(async function attemptReload() {
        _reloadRetryTimer = null;
        // Cross-origin probes cannot test an HTTP downgrade or an untrusted new
        // certificate. Navigate once so the browser can show its trust prompt.
        if (changedOrigin) {
            try { sessionStorage.removeItem('aurago.config.restart'); } catch (_) {}
            window.location.assign(target);
            return;
        }
        try {
            const response = await fetch('/api/ready', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
            if (response.ok) {
                try { sessionStorage.removeItem('aurago.config.restart'); } catch (_) {}
                window.location.assign(target);
                return;
            }
        } catch (_) { /* the listener is still restarting */ }
        if (++_reloadRetryCount < MAX_RELOAD_RETRIES) scheduleReloadWithRetry(Math.min(delayMs * 1.5, 15000));
    }, delayMs);
}

// Boot

/* ── esc() is now provided by shared.js ── */

/* ── Lazy module loader ── */
const _moduleCache = {};
const SECTION_MODULES = {
    llm_router: { m: 'llm_router', fn: 'renderLLMRouterSection' },
    heartbeat: { m: 'heartbeat', fn: 'renderHeartbeatSection' },
    providers: { m: 'providers', fn: 'renderProvidersSection' },
    realtime_speech: { m: 'realtime_speech', fn: 'renderRealtimeSpeechSection' },
    telephone_agent: { m: 'telephone_agent', fn: 'renderTelephoneAgentSection' },
    manifest: { m: 'manifest', fn: 'renderManifestSection' },
    omniroute: { m: 'omniroute', fn: 'renderOmniRouteSection' },
    dograh: { m: 'dograh', fn: 'renderDograhSection' },
    email: { m: 'email', fn: 'renderEmailSection' },
    agentmail: { m: 'agentmail', fn: 'renderAgentMailSection' },
    mcp: { m: 'mcp', fn: 'renderMCPSection' },
    sandbox: { m: 'sandbox', fn: 'renderSandboxSection' },
    onedrive: { m: 'onedrive', fn: 'renderOneDriveSection' },
    devices: { m: 'devices', fn: 'renderDevicesSection' },
    web_scraper: { m: 'scraper', fn: 'renderWebScraperSection' },
    browser_automation: { m: 'browser_automation', fn: 'renderBrowserAutomationSection' },
    space_agent: { m: 'space_agent', fn: 'renderSpaceAgentSection' },
    virtual_desktop: { m: 'virtual_desktop', fn: 'renderVirtualDesktopSection' },
    game_maker: { m: 'game_maker', fn: 'renderGameMakerSection' },
    forma: { m: 'forma', fn: 'renderFormaSection' },
    cyd_creator: { m: 'cyd_creator', fn: 'renderCYDCreatorSection' },
    chibi_sensei: { m: 'chibi_sensei', fn: 'renderChibiSenseiSection' },
    svg_generator: { m: 'svg_generator', fn: 'renderSVGGeneratorSection' },
    detective: { m: 'detective', fn: 'renderDetectiveSection' },
    newspaper: { m: 'newspaper', fn: 'renderNewspaperSection' },
    flows: { m: 'flows', fn: 'renderFlowsSection' },
    virtual_computers: { m: 'virtual_computers', fn: 'renderVirtualComputersSection' },
    media_conversion: { m: 'media_conversion', fn: 'renderMediaConversionSection' },
    video_download: { m: 'video_download', fn: 'renderVideoDownloadSection' },
    webhooks: { m: 'webhooks', fn: 'renderWebhooksSection' },
    prompts_editor: { m: 'prompts', fn: 'renderPromptsSection' },
    rules: { m: 'rules', fn: 'renderRulesSection' },
    indexing: { m: 'indexing', fn: 'renderIndexingSection' },
    backup_restore: { m: 'backup', fn: 'renderBackupSection' },
    updates: { m: 'updates', fn: 'renderUpdatesSection' },
    chromecast: { m: 'chromecast', fn: 'renderChromecastSection' },
    bluetooth: { m: 'bluetooth', fn: 'renderBluetoothSection' },
    meshcore: { m: 'meshcore', fn: 'renderMeshCoreSection' },
    network_shares: { m: 'network_shares', fn: 'renderNetworkSharesSection' },
    sip: { m: 'sip', fn: 'renderSIPSection' },
    adguard: { m: 'adguard', fn: 'renderAdGuardSection' },
    uptime_kuma: { m: 'uptime_kuma', fn: 'renderUptimeKumaSection' },
    grafana: { m: 'grafana', fn: 'renderGrafanaSection' },
    go2rtc: { m: 'go2rtc', fn: 'renderGo2RTCSection' },
    ruview: { m: 'ruview', fn: 'renderRuViewSection' },
    local_llm: { m: 'local_llm', fn: 'renderLocalLLMSection' },
    decisions: { m: 'decisions', fn: 'renderDecisionsSection' },
    local_wikipedia: { m: 'local_wikipedia', fn: 'renderLocalWikipediaSection' },
    three_d_printers: { m: 'three_d_printers', fn: 'renderThreeDPrintersSection' },
    fritzbox: { m: 'fritzbox', fn: 'renderFritzBoxSection' },
    ldap: { m: 'ldap', fn: 'renderLDAPSection' },
    webdav: { m: 'webdav', fn: 'renderWebDAVSection' },
    koofr: { m: 'koofr', fn: 'renderKoofrSection' },
    s3: { m: 's3', fn: 'renderS3Section' },
    telnyx: { m: 'telnyx', fn: 'renderTelnyxSection' },
    paperless_ngx: { m: 'paperless', fn: 'renderPaperlessSection' },
    homepage: { m: 'homepage', fn: 'renderHomepageSection' },
    netlify: { m: 'netlify', fn: 'renderNetlifySection' },
    here_now: { m: 'here_now', fn: 'renderHereNowSection' },
    treg: { m: 'treg', fn: 'renderTregSection' },
    vercel: { m: 'vercel', fn: 'renderVercelSection' },
    danger_zone: { m: 'danger', fn: 'renderDangerZoneSection' },
    truenas: { m: 'truenas', fn: 'renderTrueNASSection' },
    jellyfin: { m: 'jellyfin', fn: 'renderJellyfinSection' },
    obsidian: { m: 'obsidian', fn: 'renderObsidianSection' },
    web_config: { m: 'auth', fn: 'renderWebConfigSection' },
    firewall: { m: 'firewall', fn: 'renderFirewallSection' },
    github: { m: 'github', fn: 'renderGitHubSection' },
    google_workspace: { m: 'google_workspace', fn: 'renderGoogleWorkspaceSection' },
    gog: { m: 'gog', fn: 'renderGogSection' },
    ai_gateway: { m: 'ai_gateway', fn: 'renderAIGatewaySection' },
    composio: { m: 'composio', fn: 'renderComposioSection' },
    manus: { m: 'manus', fn: 'renderManusSection' },
    huggingface: { m: 'huggingface', fn: 'renderHuggingFaceSection' },
    kaggle: { m: 'kaggle', fn: 'renderKaggleSection' },
    whatsapp: { m: 'whatsapp', fn: 'renderWhatsAppSection' },
    evomap: { m: 'evomap', fn: 'renderEvomapSection' },
    cloudflare_tunnel: { m: 'cloudflare_tunnel', fn: 'renderCloudflareTunnelSection' },
    mcp_server: { m: 'mcp_server', fn: 'renderMCPServerSection' },
    image_generation: { m: 'image_generation', fn: 'renderImageGenerationSection' },
    music_generation: { m: 'music_generation', fn: 'renderMusicGenerationSection' },
    video_generation: { m: 'video_generation', fn: 'renderVideoGenerationSection' },
    remote_control: { m: 'remote_control', fn: 'renderRemoteControlSection' },
    security_proxy: { m: 'security_proxy', fn: 'renderSecurityProxySection' },
    memory_analysis: { m: 'memory_analysis', fn: 'renderMemoryAnalysisSection' },
    guardian: { m: 'guardian', fn: 'renderGuardianSection' },
    llm_guardian: { m: 'llm_guardian', fn: 'renderLLMGuardianSection' },
    output_compression: { m: 'output_compression', fn: 'renderOutputCompressionSection' },
    document_creator: { m: 'document_creator', fn: 'renderDocumentCreatorSection' },
    tailscale: { m: 'tailscale', fn: 'renderTailscaleSection' },
    server: { m: 'server', fn: 'renderServerSection' },
    a2a: { m: 'a2a', fn: 'renderA2ASection' },
	tts: { m: 'tts', fn: 'renderTTSSection' },
	speech_lab: { m: 'speech_lab', fn: 'renderSpeechLabSection' },
    co_agents: { m: 'co_agents', fn: 'renderCoAgentsSection' },
    sql_connections: { m: 'sql_connections', fn: 'renderSQLConnectionsSection' },
    skill_manager: { m: 'skill_manager', fn: 'renderSkillManagerSection' },
    daemon_skills: { m: 'daemon_skills', fn: 'renderDaemonSkillsSection' },
    ollama: { m: 'ollama', fn: 'renderOllamaSection' },
    mission_preparation: { m: 'mission_preparation', fn: 'renderMissionPreparationSection' },
    mqtt: { m: 'mqtt', fn: 'renderMQTTSection' },
    cyd: { m: 'cyd', fn: 'renderCYDSection' },
    yepapi: { m: 'yepapi', fn: 'renderYepAPISection' }
};

function loadModule(name) {
    if (_moduleCache[name]) return _moduleCache[name];
    _moduleCache[name] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = '/cfg/' + name + '.js?v=' + encodeURIComponent(CONFIG_ASSET_VERSION);
        s.onload = resolve;
        s.onerror = () => {
            delete _moduleCache[name];
            s.remove();
            reject(new Error('Failed to load module: ' + name));
        };
        document.head.appendChild(s);
    });
    return _moduleCache[name];
}

window.addEventListener('beforeunload', handleConfigBeforeUnload);
window.addEventListener('hashchange', handleConfigHashChange);

init();

/* ── Vault delete functions (core — used by vault modal HTML + renderField) ── */
function vaultDeletePrompt() {
    const word = t('config.vault.confirm_word_de');
    document.getElementById('vault-confirm-word').textContent = word;
    document.getElementById('vault-confirm-input').placeholder = word;
    document.getElementById('vault-confirm-input').value = '';
    document.getElementById('vault-confirm-btn').disabled = true;
    document.getElementById('modal-title').textContent = t('config.vault.delete_title');
    document.getElementById('vault-modal-desc').innerHTML = t('config.vault.delete_desc');
    document.getElementById('vault-confirm-btn').textContent = t('config.vault.destroy_button');
    document.getElementById('vault-cancel-btn').textContent = t('config.vault.cancel');
    document.getElementById('vault-delete-overlay').classList.add('active');
    setTimeout(() => document.getElementById('vault-confirm-input').focus(), 100);
}

function vaultCheckWord() {
    const word = t('config.vault.confirm_word_de');
    document.getElementById('vault-confirm-btn').disabled =
        document.getElementById('vault-confirm-input').value !== word;
}

function vaultDeleteCancel() {
    document.getElementById('vault-delete-overlay').classList.remove('active');
}

async function vaultDeleteConfirm() {
    document.getElementById('vault-confirm-btn').disabled = true;
    try {
        const resp = await fetch('/api/vault', { method: 'DELETE' });
        const data = await resp.json();
        if (resp.ok) {
            setVaultState('absent');
            document.getElementById('vault-delete-overlay').classList.remove('active');
            const cfgResp = await fetch('/api/config');
            configData = consumeConfigResponse(await cfgResp.json());
            selectSection('server');
            const toast = document.createElement('div');
            toast.className = 'cfg-vault-toast';
            toast.textContent = t('config.vault.deleted_toast');
            document.body.appendChild(toast);
            setTimeout(() => toast.remove(), 6000);
        } else {
            await showAlert(data.message || t('config.save_bar.error'));
            document.getElementById('vault-confirm-btn').disabled = false;
        }
    } catch (e) {
        await showAlert(t('config.common.network_error') + ' ' + e.message);
        document.getElementById('vault-confirm-btn').disabled = false;
    }
}

// ── Ansible: generate token ────────────────────────────────────────────────
let _ansibleGeneratedToken = '';

async function ansibleGenerateToken() {
    const btn = document.getElementById('ansible-gen-token-btn');
    const result = document.getElementById('ansible-gen-token-result');
    const preview = document.getElementById('ansible-token-preview');
    const tokenVal = document.getElementById('ansible-token-value');
    if (!btn) return;

    btn.disabled = true;
    btn.textContent = '⏳ ' + t('config.ansible.generate_token_generating');
    result.textContent = '';
    preview.classList.add('pw-u-hidden');

    try {
        const resp = await fetch('/api/ansible/generate-token', { method: 'POST' });
        const data = await resp.json();
        if (resp.ok && data.status === 'ok') {
            _ansibleGeneratedToken = data.token;
            tokenVal.textContent = data.token;
            preview.classList.remove('pw-u-hidden');
            result.textContent = t('config.ansible.generate_token_ok');
            result.style.color = 'var(--color-success)';
            // Show masked marker in the token config field if visible
            const tokenField = document.querySelector('[data-path="ansible.token"]');
            if (tokenField) tokenField.value = '••••••••';
        } else {
            result.textContent = data.error || t('config.ansible.generate_token_fail');
            result.style.color = 'var(--color-danger)';
        }
    } catch (e) {
        result.textContent = t('config.ansible.generate_token_fail') + ' ' + e.message;
        result.style.color = 'var(--color-danger)';
    } finally {
        btn.disabled = false;
        btn.innerHTML = '🔑 ' + t('config.ansible.generate_token_btn');
    }
}

function ansibleCopyToken() {
    if (!_ansibleGeneratedToken) return;
    navigator.clipboard.writeText(_ansibleGeneratedToken).then(() => {
        const fb = document.getElementById('ansible-copy-feedback');
        if (fb) {
            fb.textContent = t('config.ansible.generate_token_copied');
            setTimeout(() => { fb.textContent = ''; }, 3000);
        }
    });
}
