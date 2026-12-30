package ui

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

func TestVirtualComputersDesktopRendersControlCenter(t *testing.T) {
	t.Parallel()

	app := normalizeAssetText(mustReadUIFile(t, "js/desktop/bundles/virtual-computers.bundle.js"))
	for _, marker := range []string{
		`activeSection: 'machines'`,
		`templates: []`,
		`resourceErrors: {`,
		`pendingActions: new Set()`,
		`role="tablist"`,
		`role="tab"`,
		`role="tabpanel"`,
		`id: 'machines'`,
		`id: 'volumes'`,
		`data-action="new-agent-job"`,
		`/api/virtual-computers/templates`,
		`function fallbackTemplates()`,
		`role="dialog" aria-modal="true"`,
		`'confirm-destroy'`,
		`'confirm-delete-volume'`,
		`function openAgentRequest(state)`,
		`state.agentRequestDraft =`,
		`chat_autosend: true`,
		`chat_source_app: 'virtual-computers'`,
		`Use virtual_workspace and virtual_browser for webpages; use virtual_computer_ui`,
		`aria-live="polite"`,
	} {
		if !strings.Contains(app, marker) {
			t.Errorf("virtual computers control center missing %q", marker)
		}
	}
	if strings.Contains(app, "alert(") || strings.Contains(app, "confirm(") {
		t.Fatal("virtual computers control center must use accessible app dialogs")
	}

	workspaces := normalizeAssetText(mustReadUIFile(t, "js/desktop/apps/virtual-computers-workspaces.js"))
	if !strings.Contains(workspaces, `data-action="ask-agent"`) || !strings.Contains(workspaces, `data-role="agent-request"`) {
		t.Fatal("agent workspaces must accept a request for the AuraGo main agent")
	}
	for _, legacyUI := range []string{`id: 'tasks'`, `data-action="start-task"`, `data-role="task-instruction"`, `function startTask(state)`, `cancel_agent_task`, `/api/virtual-computers/tasks`} {
		if strings.Contains(app, legacyUI) {
			t.Errorf("normal Virtual Computers UI still exposes legacy agent jobs via %q", legacyUI)
		}
	}
}

func TestVirtualComputersMachineListPollingContract(t *testing.T) {
	t.Parallel()

	app := normalizeAssetText(mustReadUIFile(t, "js/desktop/bundles/virtual-computers.bundle.js"))
	for _, marker := range []string{
		`const machinePollIntervalMs = 5000;`,
		`machineSnapshot: JSON.stringify([])`,
		`machinePollTimer: null`,
		`machinePollInFlight: false`,
		`function normalizeMachineList(body)`,
		`function storeMachines(state, machines)`,
		`function isMachinePollingVisible(state)`,
		`async function pollMachines(state)`,
		`function scheduleMachineRefresh(state)`,
		`request('/api/virtual-computers/machines')`,
		`document.visibilityState`,
		`closest('.vd-window')`,
		`scheduleMachineRefresh(state);`,
		`clearTimeout(state.machinePollTimer)`,
	} {
		if !strings.Contains(app, marker) {
			t.Errorf("virtual computers machine polling missing %q", marker)
		}
	}

	applyStart := strings.Index(app, `function applyResourceResult`)
	applyEnd := -1
	if applyStart >= 0 {
		if offset := strings.Index(app[applyStart:], `async function refresh`); offset >= 0 {
			applyEnd = applyStart + offset
		}
	}
	if applyStart < 0 || applyEnd <= applyStart || !strings.Contains(app[applyStart:applyEnd], `storeMachines(state, normalizeMachineList(body));`) {
		t.Fatal("normal machine refresh must update the polling snapshot")
	}

	disposeStart := strings.Index(app, `function dispose(windowId)`)
	disposeEnd := -1
	if disposeStart >= 0 {
		if offset := strings.Index(app[disposeStart:], `window.VirtualComputersApp`); offset >= 0 {
			disposeEnd = disposeStart + offset
		}
	}
	if disposeStart < 0 || disposeEnd <= disposeStart || !strings.Contains(app[disposeStart:disposeEnd], `clearTimeout(state.machinePollTimer)`) {
		t.Fatal("disposing a Virtual Computers window must clear machine polling")
	}
}

func TestVirtualComputersExpiryCountdownContract(t *testing.T) {
	t.Parallel()

	app := normalizeAssetText(mustReadUIFile(t, "js/desktop/bundles/virtual-computers.bundle.js"))
	for _, marker := range []string{
		`const expiryCountdownIntervalMs = 1000;`,
		`expiryCountdownTimer: null`,
		`function formatExpiryCountdown(expiresAt, nowMs, context)`,
		`function expiryCountdownMarkup(state, machine, className)`,
		`function updateExpiryCountdowns(state)`,
		`function scheduleExpiryCountdown(state)`,
		`data-expiry-countdown`,
		`scheduleExpiryCountdown(state);`,
		`clearTimeout(state.expiryCountdownTimer)`,
	} {
		if !strings.Contains(app, marker) {
			t.Errorf("virtual computers expiry countdown missing %q", marker)
		}
	}
}

func TestVirtualComputersDesktopUsesThemeAndContainerContracts(t *testing.T) {
	t.Parallel()

	css := normalizeAssetText(mustReadUIFile(t, "css/desktop-app-virtual-computers.css"))
	for _, marker := range []string{
		"container-type: inline-size;",
		"@container (max-width: 760px)",
		".vc-app.is-vnc-expanded",
		"var(--vd-theme-app-bg)",
		"var(--vd-theme-panel-bg)",
		"var(--vd-theme-control-bg)",
		"var(--vd-theme-border)",
		"white-space: nowrap;",
		"overflow-x: auto;",
		"min-height: 44px;",
		".vc-agent-request",
		"@media (prefers-reduced-motion: reduce)",
	} {
		if !strings.Contains(css, marker) {
			t.Errorf("virtual computers stylesheet missing %q", marker)
		}
	}
}

func TestVirtualComputersControlCenterTranslations(t *testing.T) {
	t.Parallel()

	languages := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	keys := []string{
		"desktop.virtual_computers_native_title",
		"desktop.virtual_computers_native_check",
		"desktop.virtual_computers_native_disabled",
		"desktop.virtual_computers_native_ready",
		"desktop.virtual_computers_native_repair",
		"desktop.virtual_computers_native_unreachable",
		"desktop.virtual_computers_native_unchecked",
		"desktop.virtual_computers_native_checking",
		"desktop.agent_task_for_agent",
		"desktop.chat_placeholder",
		"desktop.send",
		"desktop.virtual_computers_machines",
		"desktop.virtual_computers_new",
		"desktop.virtual_computers_health_operational",
		"desktop.virtual_computers_health_degraded",
		"desktop.virtual_computers_repair_required",
		"desktop.virtual_computers_assign_blocked",
		"desktop.virtual_computers_volume_banner_repair",
		"desktop.virtual_computers_confirm_run_setup_desc",
		"desktop.virtual_computers_readonly",
		"desktop.virtual_computers_select_machine",
		"desktop.virtual_computers_template",
		"desktop.virtual_computers_network",
		"desktop.virtual_computers_network_disabled",
		"desktop.virtual_computers_network_internet",
		"desktop.virtual_computers_network_offline",
		"desktop.virtual_computers_runtime",
		"desktop.virtual_computers_expires",
		"desktop.virtual_computers_display",
		"desktop.virtual_computers_web_ports",
		"desktop.virtual_computers_templates_fallback",
		"desktop.virtual_computers_section_error",
		"desktop.virtual_computers_confirm_destroy",
		"desktop.virtual_computers_confirm_destroy_desc",
		"desktop.virtual_computers_confirm_delete_volume",
		"desktop.virtual_computers_confirm_delete_volume_desc",
		"desktop.virtual_computers_active_jobs",
		"desktop.virtual_computers_completed_jobs",
	}
	for _, language := range languages {
		language := language
		t.Run(language, func(t *testing.T) {
			t.Parallel()
			var messages map[string]string
			if err := json.Unmarshal(mustReadUIFile(t, fmt.Sprintf("lang/desktop/%s.json", language)), &messages); err != nil {
				t.Fatalf("parse desktop locale: %v", err)
			}
			for _, key := range keys {
				if strings.TrimSpace(messages[key]) == "" {
					t.Errorf("desktop locale missing non-empty %q", key)
				}
			}
		})
	}
}
