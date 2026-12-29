package ui

import (
	"strings"
	"testing"
	"time"
)

func TestVirtualComputersStatusSummaryBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage("about:blank")
	defer page.MustClose()
	page.MustEval(`() => { window.t = key => ({
		'config.virtual_computers.status_checked_at': 'Checked at',
		'config.virtual_computers.status_ready': 'Ready',
		'config.virtual_computers.status_not_ready': 'Not ready',
		'config.virtual_computers.status_configured': 'Configured',
		'config.virtual_computers.status_workspace_compatibility': 'Workspace compatibility',
		'config.virtual_computers.status_guest_probe_unavailable': 'Live guest-agent status is not checked here',
		'config.virtual_computers.status_last_setup': 'Last setup (historical)',
		'config.virtual_computers.control_plane_title': 'Control plane',
		'config.virtual_computers.agent_control_title': 'Guest workspace',
		'config.virtual_computers.enabled_label': 'Enabled',
		'config.virtual_computers.setup_finished_unhealthy': 'Setup finished unhealthy:',
		'config.virtual_computers.preflight_button': 'Host preflight',
		'config.virtual_computers.preflight_host_os': 'Host OS',
		'config.virtual_computers.preflight_architecture': 'Architecture',
		'config.virtual_computers.preflight_kvm': 'KVM',
		'config.virtual_computers.preflight_container': 'Container runtime',
		'config.virtual_computers.preflight_systemd': 'systemd',
		'config.virtual_computers.preflight_privilege': 'Root or sudo',
		'config.virtual_computers.setup_finished_installed': 'Setup finished installed:',
		'config.virtual_computers.status_disabled': 'Disabled'
	}[key] || key); }`)
	if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "cfg/virtual_computers.js"))); err != nil {
		t.Fatalf("load Virtual Computers status helpers: %v", err)
	}
	page.MustEval(`() => {
		window.__vcStatusSummary = vcCfgStatusSummary({
			enabled: true, configured: true,
			control_plane_status: { healthy: true },
			capabilities: { agent_control: true }, workspace_ready: false,
			workspace_message: 'old English upgrade warning',
			setup: { last_state: 'unhealthy', finished_at: '2026-12-27T10:00:00Z' }
		});
		window.__vcUnknownSetupSummary = vcCfgStatusSummary({
			enabled: true, configured: true, control_plane_status: { healthy: true },
			capabilities: { agent_control: false },
			setup: { last_state: 'unexpected', finished_at: '2026-12-27T11:00:00Z' }
		});
		window.cfgActionResult = { show: (id, state, message) => { window.__vcSetupOutcome = { id, state, message }; } };
		vcCfgShowSetupFinished({ last_state: 'unexpected', last_message: 'old message must not be trusted' });
		window.__vcPreflightSummary = vcCfgPreflightSummary({
			message: 'English prerequisite warning', host_os: 'linux', arch: 'amd64',
			result: { supported: false, checks: { HAS_KVM: '0', RUNNING_IN_DOCKER: '0', HAS_SYSTEMD: '1', HAS_SUDO_OR_ROOT: '1' } }
		});
	}`)
	status := page.MustEval(`() => window.__vcStatusSummary`).String()
	for _, want := range []string{"Checked at:", "Configured: Ready", "Control plane: Ready", "Workspace compatibility: Not ready", "Live guest-agent status is not checked here", "Last setup (historical):", "2026-12-27T10:00:00Z"} {
		if !strings.Contains(status, want) {
			t.Errorf("current/historical status summary missing %q in %q", want, status)
		}
	}
	if strings.Contains(status, "old English upgrade warning") {
		t.Fatal("an old workspace diagnostic was presented as current readiness")
	}
	unknownSetup := page.MustEval(`() => window.__vcUnknownSetupSummary`).String()
	if strings.Contains(unknownSetup, "Setup finished installed:") || !strings.Contains(unknownSetup, "Last setup (historical): Not ready") {
		t.Fatalf("unknown setup state became a positive installation result: %q", unknownSetup)
	}
	if got := page.MustEval(`() => JSON.stringify(window.__vcSetupOutcome)`).String(); !strings.Contains(got, `"state":"warning"`) || !strings.Contains(got, `"message":"Not ready"`) {
		t.Fatalf("unknown setup result was not neutralized: %s", got)
	}
	preflight := page.MustEval(`() => window.__vcPreflightSummary`).String()
	for _, want := range []string{"Host preflight: Not ready", "Host OS: linux", "Architecture: amd64", "KVM: Not ready", "systemd: Ready"} {
		if !strings.Contains(preflight, want) {
			t.Errorf("localized structured preflight missing %q in %q", want, preflight)
		}
	}
	if strings.Contains(preflight, "English prerequisite warning") {
		t.Fatal("preflight summary exposed the unlocalized server message")
	}
}

func TestConfigVirtualComputersAgentControlGateFeedbackBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	origin := configRefreshFixtureOriginWith(t, "de", false, func(cfg map[string]any) {
		cfg["virtual_computers"].(map[string]any)["enabled"] = true
	})
	page := browser.MustPage(origin + "/config#overview").Timeout(45 * time.Second)
	defer func() {
		page.MustEval(dropConfigUnloadGuard)
		page.MustClose()
	}()
	openConfigSection(t, page, "virtual_computers")

	selector := `#content .toggle[data-path="virtual_computers.agent_control.enabled"]`
	if page.MustEval(`selector => document.querySelector(selector)?.classList.contains('on')`, selector).Bool() {
		t.Fatal("fixture must start with agent control disabled")
	}
	page.MustEval(`() => {
		window.__configPutCalls = [];
		window.__configPutResponse = {status: 400, body: {error: 'tools.virtual_computers must be enabled before agent control'}};
		const nativeFetch = window.fetch.bind(window);
		window.fetch = (input, init = {}) => {
			const requestURL = new URL(typeof input === 'string' ? input : input.url, location.href);
			const method = String(init.method || (typeof input === 'string' ? 'GET' : input.method) || 'GET').toUpperCase();
			if (requestURL.pathname === '/api/config' && method === 'PUT') {
				window.__configPutCalls.push({body: init.body || ''});
				return Promise.resolve(new Response(JSON.stringify(window.__configPutResponse.body), {
					status: window.__configPutResponse.status,
					headers: {'Content-Type': 'application/json'}
				}));
			}
			return nativeFetch(input, init);
		};
	}`)
	clickConfigSwitch(page, selector)
	waitForJSBool(t, page, `() => !document.getElementById('btnSave').disabled`)
	page.MustElement("#btnSave").MustClick()
	waitForJSBool(t, page, `() => document.getElementById('saveStatus').textContent.includes('Agenten-Tool für Virtuelle Computer')`)

	patch := page.MustEval(`() => JSON.stringify(JSON.parse(window.__configPutCalls[0].body))`).String()
	if !page.MustEval(`() => {
		const patch = JSON.parse(window.__configPutCalls[0].body);
		return Object.keys(patch).length === 1 &&
			Object.keys(patch.virtual_computers || {}).length === 1 &&
			Object.keys(patch.virtual_computers.agent_control || {}).length === 1 &&
			patch.virtual_computers.agent_control.enabled === true;
	}`).Bool() {
		t.Fatalf("agent-control toggle did not send only its exact config patch: %s", patch)
	}
	feedback := page.MustEval(`() => document.getElementById('saveStatus').textContent`).String()
	if strings.Contains(feedback, "virtual_computers must be enabled") || strings.Contains(feedback, "<") {
		t.Fatalf("known gate failure exposed backend text: %q", feedback)
	}

	if !page.MustEval(`() => {
		const cases = [
			[{code: 'sip_use_dedicated_api', message: 'private detail'}, 'config.save_bar.sip_use_dedicated_api'],
			[{code: 'storage_switch_required', message: 'private detail'}, 'config.save_bar.storage_switch_required'],
			[{code: 'workspace_compatibility_unverified', message: 'private detail'}, 'config.virtual_computers.workspace_compatibility_unverified'],
			[{code: 'control_plane_repair_required', message: 'private detail'}, 'config.virtual_computers.gate_setup_not_verified'],
			[{code: 'workspace_agent_upgrade_required', message: 'private detail'}, 'config.virtual_computers.gate_workspace_upgrade_required'],
			[{error: 'agent control must be enabled before native applications'}, 'config.virtual_computers.gate_native_apps_requires_agent_control'],
			[{error: 'virtual_computers must be enabled before agent control'}, 'config.virtual_computers.gate_agent_control_requires_virtual_computers'],
			[{error: 'tools.virtual_computers must be enabled before agent control'}, 'config.virtual_computers.gate_agent_control_requires_tool'],
			[{error: 'boringd URL is not configured'}, 'config.virtual_computers.gate_agent_control_requires_boringd_url']
		];
		return cases.every(([result, key]) => configSaveErrorText(result) === t(key));
	}`).Bool() {
		t.Fatal("a recognized VM gate response did not map to its localized safe message")
	}

	page.MustEval(`() => {
		window.__configPutResponse = {status: 400, body: {
			error: '<img src=x onerror=window.__configInjected=true>',
			message: '<svg onload=window.__configInjected=true>'
		}};
	}`)
	page.MustElement("#btnSave").MustClick()
	waitForJSBool(t, page, `() => window.__configPutCalls.length === 2 && document.getElementById('saveStatus').textContent.includes(t('config.save_bar.error'))`)
	if page.MustEval(`() => !!document.querySelector('#saveStatus img, #saveStatus svg') || window.__configInjected === true || /<(?:img|svg)\b/i.test(document.getElementById('saveStatus').textContent)`).Bool() {
		t.Fatal("unrecognized backend error was rendered or interpreted as HTML")
	}
}
