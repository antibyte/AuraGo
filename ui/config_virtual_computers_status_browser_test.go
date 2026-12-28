package ui

import (
	"strings"
	"testing"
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
