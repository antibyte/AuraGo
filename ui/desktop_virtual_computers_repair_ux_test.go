package ui

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
)

var virtualComputersRepairConfigKeys = []string{
	"setup_running", "setup_running_hint", "setup_finished_installed", "setup_finished_failed", "setup_finished_unhealthy",
	"workspace_compatibility_unverified",
}

func TestVirtualComputersRepairConfigTranslations(t *testing.T) {
	t.Parallel()

	languages := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	for _, language := range languages {
		language := language
		t.Run(language, func(t *testing.T) {
			t.Parallel()
			var messages map[string]string
			if err := json.Unmarshal(mustReadUIFile(t, fmt.Sprintf("lang/config/virtual_computers/%s.json", language)), &messages); err != nil {
				t.Fatalf("parse config locale: %v", err)
			}
			for _, key := range virtualComputersRepairConfigKeys {
				if value, ok := messages["config.virtual_computers."+key]; !ok || strings.TrimSpace(value) == "" {
					t.Errorf("config locale %s missing non-empty %q", language, key)
				}
			}
			if !strings.Contains(messages["config.virtual_computers.setup_running"], "{seconds}") {
				t.Errorf("config locale %s setup_running lost the {seconds} placeholder", language)
			}
		})
	}
}

// The config page has no browser harness, so its resume and polling paths are pinned statically.
func TestVirtualComputersConfigResumesRunningSetup(t *testing.T) {
	t.Parallel()

	vcJS := normalizeAssetText(mustReadUIFile(t, "cfg/virtual_computers.js"))
	for _, want := range []string{
		`void vcCfgResumeSetupWatch();`,
		`body.setup.running !== true`,
		`outcome && outcome.network`,
		`window.setInterval(() => { void vcCfgPollSetup(); }, 5000)`,
		`Date.parse(setup.started_at)`,
		`id="vc-setup-hint" hidden`,
		`config.virtual_computers.setup_running`,
		`setup.last_state`,
		`setup.last_message`,
		`btn.disabled = disabled`,
	} {
		if !strings.Contains(vcJS, want) {
			t.Errorf("virtual computers config setup watch missing %q", want)
		}
	}
	// Both timers are cleared when the run ends or the section is gone.
	if strings.Count(vcJS, "window.clearInterval(_vcSetupWatch.") < 2 {
		t.Error("the setup watch must clear its tick and poll timers")
	}
}

func TestVirtualComputersRepairUXStaticContract(t *testing.T) {
	t.Parallel()

	app := normalizeAssetText(mustReadUIFile(t, "js/desktop/apps/virtual-computers-view.js")) + normalizeAssetText(mustReadUIFile(t, "js/desktop/apps/virtual-computers-controls.js")) + normalizeAssetText(mustReadUIFile(t, "js/desktop/apps/virtual-computers-operations.js"))
	for _, want := range []string{
		`role="status" data-role="setup-banner"`,
		`role="alert" data-role="repair-banner"`,
		`data-action="run-setup"`,
		`kind: 'run-setup'`,
		`/api/virtual-computers/setup/install', jsonRequest('POST', {})`,
		`if (state.setupPollTimer) clearTimeout(state.setupPollTimer);`,
		`if (state.setupAcceptTimer) clearTimeout(state.setupAcceptTimer);`,
		`data-setup-elapsed`,
		`function volumeRetentionNeedsRepair(state)`,
		`function workspaceCheckFailed(state)`,
		`function agentTasksBlocked(state)`,
		`desktop.virtual_computers_health_degraded`,
		`'err_workspace_agent_upgrade_required'`,
		`'err_workspace_compatibility_unverified'`,
		`notify(state, tx(state.context, 'desktop.virtual_computers_assign_blocked'), 'error')`,
		`setModalError(state, tx(state.context, K + 'assign_blocked'))`,
	} {
		if !strings.Contains(app, want) {
			t.Errorf("virtual computers app missing %q", want)
		}
	}
	workspaces := normalizeAssetText(mustReadUIFile(t, "js/desktop/apps/virtual-computers-workspaces.js"))
	if !strings.Contains(workspaces, `const blocked = ui.agentTasksBlocked(state);`) {
		t.Error("the Workspace request picker must use the shared agent-job guard")
	}
	if !strings.Contains(workspaces, `${blocked ? ' disabled' : ''}>${machineOptions}</optgroup>`) {
		t.Error("the picker's running computers group must be disabled while Install / Repair runs or is pending")
	}
}

const virtualComputersRepairFixture = `() => {
 window.fixtureStatus.capabilities.agent_control = true;
 window.fixtureMachines = [{id:'vm-1', name:'box', template:'python', status:'running', display:false}];
 window.repairNotices = [];
 window.repairContext = {t: (...args) => window.repairDict(...args), notify: notice => window.repairNotices.push(notice)};
 window.repairDict = (key, vars) => {
   if (key === 'desktop.virtual_computers_duration_minutes') return vars.count + ' min';
   if (key === 'desktop.virtual_computers_duration_seconds') return vars.count + ' sec';
   if (key === 'desktop.virtual_computers_setup_running') return 'RUNNING ' + vars.elapsed;
   return key;
 };
}`

func loadRepairUXApp(t *testing.T, browser *rod.Browser, windowID string, status string) *rod.Page {
	t.Helper()
	page := browser.MustPage("about:blank").Timeout(60 * time.Second)
	page.MustWaitLoad()
	page.MustEval(virtualComputersOverhaulFixture)
	page.MustEval(virtualComputersRepairFixture)
	page.MustEval(`s => {
 const next = JSON.parse(s);
 const capabilities = Object.assign({}, window.fixtureStatus.capabilities, next.capabilities || {});
 Object.assign(window.fixtureStatus, next, {capabilities});
}`, status)
	page.MustEval(`source => { (0,eval)(source); }`, string(mustReadUIFile(t, "js/desktop/apps/virtual-computers-workspaces.js")))
	app := strings.Join([]string{
		string(mustReadUIFile(t, "js/desktop/apps/virtual-computers-view.js")),
		string(mustReadUIFile(t, "js/desktop/apps/virtual-computers-controls.js")),
		string(mustReadUIFile(t, "js/desktop/apps/virtual-computers-operations.js")),
	}, "\n")
	page.MustEval(`source => { (0,eval)(source); }`, app)
	page.MustEval(`id => window.VirtualComputersApp.render(document.querySelector('#app'), id, window.repairContext)`, windowID)
	return page
}

func TestVirtualComputersRepairDegradesAndBlocksAffectedJobsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := loadRepairUXApp(t, browser, "repair-gates-agent-jobs", `{"repair_required":true,"setup":{"running":false}}`)
	for index, section := range []string{"machines", "workspaces", "volumes"} {
		if index > 0 {
			page.MustElement(`[data-action="section"][data-section="` + section + `"]`).MustClick()
		}
		if section == "workspaces" {
			page.MustWait(`() => !!document.querySelector('[data-action="ask-agent"]')`)
		}
		if got := page.MustElement(".vc-status").MustText(); !strings.Contains(got, "desktop.virtual_computers_health_degraded") {
			t.Fatalf("%s status = %q, want degraded", section, got)
		}
		if !page.MustEval(`() => document.querySelector('[data-action="new-agent-job"]').disabled && document.querySelector('[data-action="new-agent-job"]').title === 'desktop.virtual_computers_assign_blocked'`).Bool() {
			t.Fatalf("agent job action was not clearly disabled in %s", section)
		}
		if section == "workspaces" {
			if !page.MustEval(`() => document.querySelector('[data-action="ask-agent"]').disabled`).Bool() {
				t.Fatal("workspace job remained startable while workspace repair is required")
			}
			page.MustEval(`() => document.querySelector('[data-action="ask-agent"]').dispatchEvent(new MouseEvent('click', {bubbles:true,cancelable:true}))`)
		}
		page.MustEval(`() => document.querySelector('[data-action="new-agent-job"]').dispatchEvent(new MouseEvent('click', {bubbles:true,cancelable:true}))`)
		page.MustEval(`() => document.querySelector('[data-action="assign-agent"]')?.dispatchEvent(new MouseEvent('click', {bubbles:true,cancelable:true}))`)
	}
	if !page.MustEval(`() => window.requests.every(request => !request.startsWith('POST '))`).Bool() {
		t.Fatal("repair-required agent jobs remained startable or setup ran automatically")
	}
	page.MustEval(`() => window.VirtualComputersApp.dispose('repair-gates-agent-jobs')`)
	page.MustClose()

	for _, check := range []struct {
		name       string
		status     string
		messageKey string
		repair     bool
	}{
		{name: "workspace-not-ready", status: `{"repair_required":false,"workspace_ready":false,"workspace_agent_upgrade_required":false,"capabilities":{"volume_retention":true}}`, messageKey: "desktop.virtual_computers_err_workspace_compatibility_unverified"},
		{name: "workspace-upgrade-without-repair-flag", status: `{"workspace_ready":false,"workspace_agent_upgrade_required":true,"capabilities":{"volume_retention":true}}`, messageKey: "desktop.virtual_computers_err_workspace_agent_upgrade_required"},
		{name: "workspace-upgrade-required", status: `{"repair_required":true,"workspace_ready":false,"workspace_agent_upgrade_required":true,"capabilities":{"volume_retention":true}}`, messageKey: "desktop.virtual_computers_repair_required", repair: true},
	} {
		page = loadRepairUXApp(t, browser, check.name, check.status)
		for index, section := range []string{"machines", "workspaces", "volumes"} {
			if index > 0 {
				page.MustElement(`[data-action="section"][data-section="` + section + `"]`).MustClick()
			}
			if section == "workspaces" {
				page.MustWait(`() => !!document.querySelector('[data-action="ask-agent"]')`)
			}
			if got := page.MustElement(".vc-status").MustText(); !strings.Contains(got, "desktop.virtual_computers_health_degraded") {
				t.Fatalf("%s status = %q, want degraded", section, got)
			}
			if !check.repair {
				if !page.MustEval(`key => document.querySelector('[data-role="workspace-check-banner"]')?.textContent.includes(key) && document.querySelector('[data-role="repair-banner"]') === null && document.querySelector('[data-action="run-setup"]') === null && document.querySelector('[data-action="new-agent-job"]').disabled && document.querySelector('[data-action="new-agent-job"]').title === 'desktop.virtual_computers_assign_blocked'`, check.messageKey).Bool() {
					t.Fatalf("workspace warning or job guard missing in %s", section)
				}
			} else if !page.MustEval(`key => document.querySelector('[data-role="repair-banner"]')?.textContent.includes(key) && document.querySelector('[data-action="run-setup"]') !== null && document.querySelector('[data-action="new-agent-job"]').disabled`, check.messageKey).Bool() {
				t.Fatalf("confirmed mismatch repair action or job guard missing in %s", section)
			}
			if section == "workspaces" && !page.MustEval(`() => document.querySelector('[data-action="ask-agent"]').disabled`).Bool() {
				t.Fatal("workspace job remained startable after the workspace check failed")
			}
			if section == "workspaces" {
				page.MustEval(`() => document.querySelector('[data-action="ask-agent"]').dispatchEvent(new MouseEvent('click', {bubbles:true,cancelable:true}))`)
			}
			page.MustEval(`() => document.querySelector('[data-action="new-agent-job"]').dispatchEvent(new MouseEvent('click', {bubbles:true,cancelable:true}))`)
			page.MustEval(`() => document.querySelector('[data-action="assign-agent"]')?.dispatchEvent(new MouseEvent('click', {bubbles:true,cancelable:true}))`)
		}
		if !page.MustEval(`() => window.requests.every(request => !request.startsWith('POST '))`).Bool() {
			t.Fatal("workspace readiness failure triggered an automatic mutation")
		}
		page.MustEval(`id => window.VirtualComputersApp.dispose(id)`, check.name)
		page.MustClose()
	}

	page = loadRepairUXApp(t, browser, "legacy-status", `{"repair_required":false,"capabilities":{"volume_retention":true}}`)
	if got := page.MustElement(".vc-status").MustText(); !strings.Contains(got, "desktop.virtual_computers_health_operational") {
		t.Fatalf("legacy status without workspace fields = %q, want existing behavior", got)
	}
	if page.MustEval(`() => document.querySelector('[data-action="new-agent-job"]').disabled || document.querySelector('[data-role="workspace-check-banner"]')`).Bool() {
		t.Fatal("legacy status without workspace fields was treated as a failed check")
	}
	page.MustEval(`() => window.VirtualComputersApp.dispose('legacy-status')`)
	page.MustClose()

	page = loadRepairUXApp(t, browser, "repair-gates-volume-only", `{"repair_required":false,"setup":{"running":false}}`)
	if got := page.MustElement(".vc-status").MustText(); !strings.Contains(got, "desktop.virtual_computers_health_degraded") {
		t.Fatalf("volume-only repair status = %q, want degraded", got)
	}
	page.MustElement(`[data-role="status-region"] .vc-volume-banner[role="status"]`)
	if page.MustEval(`() => document.querySelector('[data-action="new-agent-job"]').disabled`).Bool() {
		t.Fatal("volume-retention repair blocked unrelated agent jobs")
	}
	page.MustEval(`() => window.VirtualComputersApp.dispose('repair-gates-volume-only')`)
	page.MustClose()
}

func TestVirtualComputersRunningSetupBannerBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	started := time.Now().Add(-125 * time.Second).UTC().Format(time.RFC3339)
	page := loadRepairUXApp(t, newSmokeBrowser(t), "setup-running", `{"setup":{"running":true,"action":"install","started_at":"`+started+`","finished_at":"","last_state":"","last_message":""}}`)
	banner := page.MustElement(`[data-role="setup-banner"][role="status"]`)
	if text := banner.MustText(); !strings.Contains(text, "RUNNING 2 min") {
		t.Fatalf("running banner does not show the elapsed time: %q", text)
	}
	page.MustElement(`[data-action="select-machine"][data-id="vm-1"]`)
	page.MustElement(`[data-action="assign-agent"][disabled]`)
	if title := page.MustEval(`() => document.querySelector('[data-action="assign-agent"]').title`).Str(); title != "desktop.virtual_computers_assign_blocked" {
		t.Fatalf("assign button lacks the explanation, title = %q", title)
	}
	if page.MustEval(`() => !!document.querySelector('[data-role="repair-banner"]')`).Bool() {
		t.Fatal("the repair banner must not show while Install / Repair runs")
	}
	// The elapsed time moves on with the one-second countdown tick.
	page.MustEval(`() => {
 const now = Date.now();
 Date.now = () => now;
 document.querySelector('[data-setup-elapsed]').dataset.setupElapsed = String(now - 54951);
 }`)
	page.MustWait(`() => document.querySelector('[data-setup-elapsed]').textContent === '54 sec'`)
	page.MustEval(`() => { const node = document.querySelector('[data-setup-elapsed]'); node.dataset.setupElapsed = String(Date.now() - 305000); }`)
	page.MustWait(`() => document.querySelector('[data-setup-elapsed]').textContent === '5 min'`)
	// The status is re-read while the run is active, and the end of the run clears the banner.
	page.MustEval(`() => { window.fixtureStatus.setup = {running:false, last_state:'installed'}; window.statusReads = window.requests.filter(r => r.endsWith('/setup/status')).length; }`)
	page.MustWait(`() => window.requests.filter(r => r.endsWith('/setup/status')).length > window.statusReads && !document.querySelector('[data-role="setup-banner"]')`)
	page.MustEval(`() => window.VirtualComputersApp.dispose('setup-running')`)
}

func TestVirtualComputersRepairRequiredBannerStartsSetupBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := loadRepairUXApp(t, newSmokeBrowser(t), "repair-required", `{"repair_required":true,"setup":{"running":false}}`)
	page.MustElement(`[data-role="repair-banner"][role="alert"]`)
	page.MustElement(`[data-action="select-machine"][data-id="vm-1"]`)
	page.MustElement(`[data-action="assign-agent"][disabled]`)
	// Install / Repair answers only after the whole run: keep the request open.
	page.MustEval(`() => {
 const inner = window.fetch;
 window.setupPosts = [];
 window.fetch = (path, options = {}) => {
   if ((options.method || 'GET') === 'POST' && path === '/api/virtual-computers/setup/install') {
     window.setupPosts.push(options.body);
     return new Promise(resolve => { window.finishSetup = () => resolve(new Response(JSON.stringify({status:'installed'}), {status:200, headers:{'Content-Type':'application/json'}})); });
   }
   return inner(path, options);
 };
 }`)
	page.MustElement(`[data-role="repair-banner"] [data-action="run-setup"]`).MustClick()
	dialog := page.MustElement(`[role="dialog"]`)
	if !strings.Contains(dialog.MustText(), "desktop.virtual_computers_confirm_run_setup_desc") {
		t.Fatalf("the confirmation does not explain the consequences: %q", dialog.MustText())
	}
	if !page.MustEval(`() => document.querySelector('[data-role="modal-submit"]').classList.contains('danger')`).Bool() {
		t.Fatal("the confirmation is not styled as dangerous")
	}
	page.MustElement(`[data-role="modal-submit"]`).MustClick()
	// The dialog closes after the short wait and the running banner takes over while the POST is still open.
	page.MustElement(`[data-role="setup-banner"][role="status"]`)
	page.MustWait(`() => !document.querySelector('[role="dialog"]')`)
	if got := page.MustEval(`() => JSON.stringify(window.setupPosts)`).Str(); got != `["{}"]` {
		t.Fatalf("install POST bodies = %s, want one empty object", got)
	}
	if page.MustEval(`() => !!document.querySelector('[data-role="repair-banner"]')`).Bool() {
		t.Fatal("the repair banner stayed next to the running banner")
	}
	// Finishing the request refreshes the status.
	page.MustEval(`() => { window.fixtureStatus.repair_required = false; window.fixtureStatus.setup = {running:false, last_state:'installed'}; window.finishSetup(); }`)
	page.MustWait(`() => !document.querySelector('[data-role="setup-banner"]') && !document.querySelector('[data-role="repair-banner"]')`)
	page.MustWait(`() => !document.querySelector('[data-action="assign-agent"][disabled]')`)
	page.MustEval(`() => window.VirtualComputersApp.dispose('repair-required')`)
}

func TestVirtualComputersRepairFailureStaysVisibleBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := loadRepairUXApp(t, newSmokeBrowser(t), "repair-failed", `{"repair_required":true,"setup":{"running":false}}`)
	const detail = `Incompatible workspace assets <img id="unexpected">`
	page.MustEval(`detail => {
 const inner = window.fetch;
 window.fetch = (path, options = {}) => {
   if ((options.method || 'GET') === 'POST' && path === '/api/virtual-computers/setup/install') {
     return new Promise(resolve => { window.finishSetup = () => {
       const log = 'Installing dependencies…\n'.repeat(5000) + detail;
       window.fixtureStatus.setup = {running:false, last_state:'unhealthy', last_message:log};
       resolve(new Response(JSON.stringify({status:'unhealthy', setup:{message:log}}), {status:200, headers:{'Content-Type':'application/json'}}));
     }; });
   }
   return inner(path, options);
 };
 }`, detail)
	page.MustElement(`[data-role="repair-banner"] [data-action="run-setup"]`).MustClick()
	page.MustElement(`[data-role="modal-submit"]`).MustClick()
	page.MustElement(`[data-role="setup-banner"]`)
	page.MustEval(`() => window.finishSetup()`)
	banner := page.MustElement(`[data-role="repair-banner"].is-error`)
	if text := banner.MustText(); !strings.Contains(text, detail) || strings.Contains(text, "desktop.virtual_computers_repair_required") {
		t.Fatalf("failed repair banner = %q", text)
	}
	if page.MustEval(`() => !!document.querySelector('#unexpected') || window.repairNotices.some(notice => notice.message === 'desktop.virtual_computers_toast_setup_done')`).Bool() {
		t.Fatal("an unhealthy repair rendered markup or announced success")
	}
	if got := page.MustEval(`() => window.repairNotices.find(notice => notice.type === 'error')?.message || ''`).Str(); got != "desktop.virtual_computers_toast_setup_failed" {
		t.Fatalf("setup notification must contain only the failure summary (got %d bytes)", len(got))
	}
	page.MustEval(`() => window.VirtualComputersApp.render(document.querySelector('#app'), 'repair-failed', window.repairContext)`)
	if text := page.MustElement(`[data-role="repair-banner"].is-error`).MustText(); !strings.Contains(text, detail) {
		t.Fatalf("reopened repair banner = %q", text)
	}
	page.MustEval(`() => window.VirtualComputersApp.dispose('repair-failed')`)
}

func TestVirtualComputersOlderBackendShowsNoBannerBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := loadRepairUXApp(t, newSmokeBrowser(t), "old-backend", `{}`)
	page.MustElement(`[data-action="select-machine"][data-id="vm-1"]`)
	page.MustElement(`[data-action="assign-agent"]:not([disabled])`)
	if page.MustEval(`() => !!document.querySelector('[data-role="setup-banner"], [data-role="repair-banner"]')`).Bool() {
		t.Fatal("a status without setup fields must not show an Install / Repair banner")
	}
	page.MustEval(`() => window.VirtualComputersApp.dispose('old-backend')`)
}
