package ui

import (
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

func TestConfigPrecisionWorkspaceIsOptIn(t *testing.T) {
	t.Parallel()

	configHTML := normalizeAssetText(mustReadUIFile(t, "config.html"))
	for _, marker := range []string{
		`<body class="pw-page"`,
		`/css/precision-workspace.css`,
		`/css/config-workspace.css`,
		`/js/config/state.js`,
		`/js/config/feedback.js`,
		`/js/config/actions.js`,
	} {
		if !strings.Contains(configHTML, marker) {
			t.Fatalf("config.html missing Precision Workspace marker %q", marker)
		}
	}

	for _, page := range []string{"index.html", "desktop.html"} {
		content := normalizeAssetText(mustReadUIFile(t, page))
		for _, forbidden := range []string{"precision-workspace", "config-workspace", "/js/config/state.js", "/js/config/actions.js"} {
			if strings.Contains(content, forbidden) {
				t.Fatalf("protected %s must not load %q", page, forbidden)
			}
		}
	}
}

func TestConfigPrecisionWorkspaceTypographyAndDensityContract(t *testing.T) {
	t.Parallel()

	foundation := normalizeAssetText(mustReadUIFile(t, "css/precision-workspace.css"))
	for _, marker := range []string{
		`.pw-page {`,
		`--pw-canvas: #12161d;`,
		`--pw-surface: #1a212b;`,
		`--pw-accent: #ed764d;`,
		`--pw-control-size: 1rem;`,
		`--pw-label-size: 0.9375rem;`,
		`--pw-help-size: 0.875rem;`,
		`--pw-meta-size: 0.8125rem;`,
		`.pw-page[data-density="compact"]`,
		`cubic-bezier(0.32, 0.72, 0, 1)`,
		`@media (prefers-reduced-motion: reduce)`,
	} {
		if !strings.Contains(foundation, marker) {
			t.Fatalf("precision-workspace.css missing %q", marker)
		}
	}

	shell := normalizeAssetText(mustReadUIFile(t, "css/config-workspace.css"))
	for _, marker := range []string{
		`min-height: 100dvh;`,
		`width: 296px;`,
		`max-width: 1120px;`,
		`@media (max-width: 899px)`,
		`min-height: 44px;`,
		// Config dialogs are scoped to the opted-in body.
		`.pw-unsaved-overlay {`,
		`.pw-unsaved-card.modal-card,`,
		`max-width: min(640px, calc(100vw - 2rem));`,
		`.pw-unsaved-actions.modal-actions,`,
		`flex-wrap: wrap;`,
		`.pw-unsaved-actions > button {`,
	} {
		if !strings.Contains(shell, marker) {
			t.Fatalf("config-workspace.css missing %q", marker)
		}
	}
	if !strings.Contains(shell, `.pw-page[data-workspace-page="config"] .pw-unsaved-overlay`) {
		t.Fatal("unsaved modal styles must stay within the config body")
	}
}

func TestConfigPrecisionWorkspaceKeepsShellFixedWhileContentScrolls(t *testing.T) {
	t.Parallel()

	workspace := normalizeAssetText(mustReadUIFile(t, "css/config-workspace.css"))
	for _, marker := range []string{
		`.pw-page[data-workspace-page="config"] {`,
		`height: 100dvh;`,
		`overflow: hidden;`,
		`.pw-page[data-workspace-page="config"] .cfg-layout {`,
		`min-height: 0;`,
		`.pw-page[data-workspace-page="config"] .cfg-sidebar {`,
		`overflow-y: auto;`,
		`.pw-page[data-workspace-page="config"] .cfg-content {`,
		`overflow-y: auto;`,
	} {
		if !strings.Contains(workspace, marker) {
			t.Fatalf("config workspace shell missing %q", marker)
		}
	}
}

func TestConfigStateAndActionContractsAreLoaded(t *testing.T) {
	t.Parallel()

	state := normalizeAssetText(mustReadUIFile(t, "js/config/state.js"))
	for _, marker := range []string{
		`window.AuraConfigState`,
		`init: init`,
		`beginSection: beginSection`,
		`dirtyPaths: dirtyPaths`,
		`buildPatch: buildPatch`,
		`validate: validate`,
		`commit: commit`,
		`discard: discard`,
		`markSaved: markSaved`,
		`bind: bind`,
		`subscribe: subscribe`,
	} {
		if !strings.Contains(state, marker) {
			t.Fatalf("config state contract missing %q", marker)
		}
	}

	actions := normalizeAssetText(mustReadUIFile(t, "js/config/actions.js"))
	for _, marker := range []string{
		`window.AuraConfigActions`,
		`register: register`,
		`refresh: refresh`,
		`run: run`,
		`requiresSaved`,
		`aria-disabled`,
		`aria-busy`,
	} {
		if !strings.Contains(actions, marker) {
			t.Fatalf("config action contract missing %q", marker)
		}
	}
}

func TestConfigMainUsesPrecisionStateForSaveAndDiscard(t *testing.T) {
	t.Parallel()

	mainJS := normalizeAssetText(mustReadUIFile(t, "js/config/main.js"))
	for _, marker := range []string{
		`window.AuraConfigState.init(configData)`,
		`window.AuraConfigState.beginSection(key)`,
		`window.AuraConfigState.buildPatch()`,
		`window.AuraConfigState.commitSent(configData, sentDraft)`,
		`window.AuraConfigState.discard()`,
		`config.unsaved_changes.save_and_continue`,
	} {
		if !strings.Contains(mainJS, marker) {
			t.Fatalf("config main.js missing state integration marker %q", marker)
		}
	}
}

func TestConfigSecretDialogSubmissionsUseExplicitInput(t *testing.T) {
	t.Parallel()

	for file, marker := range map[string]string{
		"cfg/sql_connections.js": `getUserEnteredSecret(document.getElementById('sqlconn-field-password'))`,
		"cfg/secrets.js":         `secretsUserEnteredValue(secretValueInput)`,
		"cfg/meshcore.js":        `getUserEnteredSecret(pin)`,
	} {
		if !strings.Contains(normalizeAssetText(mustReadUIFile(t, file)), marker) {
			t.Errorf("%s must reject an unedited browser-filled secret", file)
		}
	}
	secrets := normalizeAssetText(mustReadUIFile(t, "cfg/secrets.js"))
	for _, marker := range []string{`for="secret-key"`, `for="secret-value"`, `aria-describedby="secret-value-help"`, `aria-controls="secret-value"`, `aria-pressed="false"`, `secretsTogglePassword(this)`, `window.AuraSecretInput.bind(secretValueInput)`, `secretsUserEnteredValue(secretValueInput)`} {
		if !strings.Contains(secrets, marker) {
			t.Errorf("Secrets dialog missing accessible control contract %q", marker)
		}
	}
	guard := normalizeAssetText(mustReadUIFile(t, "js/shared/explicit-secret-input.js"))
	for _, marker := range []string{"mobileInput(event)", "insertFromComposition", "event.inputType?.startsWith('delete')"} {
		if !strings.Contains(guard, marker) {
			t.Errorf("Standalone Secrets input guard missing %q", marker)
		}
	}
	providers := normalizeAssetText(mustReadUIFile(t, "cfg/providers.js"))
	for _, marker := range []string{"providerModalSnapshot", "providerOAuthConfigFromInputs", "getUserEnteredSecret(el)", "getUserEnteredSecret(document.getElementById('prov-key'))", "getUserEnteredSecret(document.getElementById('prov-oauth-client-secret'))"} {
		if !strings.Contains(providers, marker) {
			t.Errorf("Provider secret flow missing explicit-input contract %q", marker)
		}
	}

	state := normalizeAssetText(mustReadUIFile(t, "js/config/state.js"))
	for _, marker := range []string{"insertReplacementText", "insertFromComposition", "isMobileTextInputEvent(event)", "navigator.userAgentData?.mobile === true", "event.inputType?.startsWith('delete')", "resetSecretInputState()", "getUserEnteredSecret: userEnteredSecretValue", "keyup", "Date.now() - gestureAt <= 1500", "pendingSecretInputEdits.set(element, pendingMarker)", "pendingSecretInputEdits.get(element) === pendingMarker", "if (!hasUserEnteredSecretValue(element))"} {
		if !strings.Contains(state, marker) {
			t.Errorf("Config secret input guard missing %q", marker)
		}
	}
	mainJS := normalizeAssetText(mustReadUIFile(t, "js/config/main.js"))
	for _, marker := range []string{"configChangedFieldLabel", "config.precision.changed_field"} {
		if !strings.Contains(mainJS, marker) {
			t.Errorf("Config change summary missing %q", marker)
		}
	}

	locales := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	var english map[string]string
	for _, locale := range locales {
		var values map[string]string
		if err := json.Unmarshal(mustReadUIFile(t, "lang/config/secrets/"+locale+".json"), &values); err != nil {
			t.Fatalf("parse %s Secrets translations: %v", locale, err)
		}
		for _, key := range []string{"config.secrets.show_value", "config.secrets.hide_value"} {
			if strings.TrimSpace(values[key]) == "" {
				t.Errorf("%s is missing non-empty translation %q", locale, key)
			}
		}
		if locale == "en" {
			english = values
		}
	}
	for _, locale := range locales {
		if locale == "en" {
			continue
		}
		var values map[string]string
		if err := json.Unmarshal(mustReadUIFile(t, "lang/config/secrets/"+locale+".json"), &values); err != nil {
			t.Fatalf("parse %s Secrets translations: %v", locale, err)
		}
		for _, key := range []string{"config.secrets.show_value", "config.secrets.hide_value"} {
			if values[key] == english[key] {
				t.Errorf("%s %q must be translated, not copied from English", locale, key)
			}
		}
	}
}

func TestConfigStateBrowserSmoke(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the headless browser smoke test")
	}

	browser := newSmokeBrowser(t)
	page := browser.MustPage("about:blank")
	page.MustSetViewport(1024, 768, 1, false)
	defer page.MustClose()
	page.MustSetDocumentContent(`
		<input id="port" data-path="server.port" type="number" value="8080">
		<input id="api-key" data-path="provider.api_key" type="password">
		<input id="secret-dialog" type="password">
		<select id="context" data-path="local_llm.context_size" data-type="number">
			<option value="2048">2K</option>
			<option value="8192" selected>8K</option>
		</select>
	`)
	if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "js/config/state.js"))); err != nil {
		t.Fatalf("load config state: %v", err)
	}

	page.MustEval(`() => {
		window.AuraConfigState.init({server: {port: 8080}, local_llm: {context_size: 2048}, provider: {api_key: '••••••••'}});
		window.AuraConfigState.bind(document);
		window.AuraConfigState.setRules({
			'server.port': {type: 'number', min: 1, max: 65535, required: true},
			'local_llm.context_size': {type: 'number', required: true}
		});
		const input = document.getElementById('port');
		input.value = '9090';
		input.dispatchEvent(new Event('input', {bubbles: true}));
		const context = document.getElementById('context');
		context.value = '8192';
		context.dispatchEvent(new Event('change', {bubbles: true}));
	}`)

	if got := page.MustEval(`() => window.AuraConfigState.get('server.port')`).Int(); got != 9090 {
		t.Fatalf("draft port = %d, want 9090", got)
	}
	if !page.MustEval(`() => window.AuraConfigState.isDirty()`).Bool() {
		t.Fatal("state should be dirty after bound input change")
	}
	if !page.MustEval(`() => window.AuraConfigState.validate().valid`).Bool() {
		t.Fatal("9090 should satisfy the configured port rule")
	}
	if got := page.MustEval(`() => window.AuraConfigState.get('local_llm.context_size')`).Int(); got != 8192 {
		t.Fatalf("draft Local LLM context size = %d, want numeric 8192", got)
	}
	page.MustEval(`() => window.AuraConfigState.discard()`)
	page.MustEval(`() => {
		for (const input of [document.getElementById('api-key'), document.getElementById('secret-dialog')]) {
			input.value = 'simulated-password-manager-value';
			input.dispatchEvent(new Event('input', {bubbles: true}));
			input.dispatchEvent(new Event('change', {bubbles: true}));
		}
		window.AuraConfigState.syncFromDOM();
	}`)
	if page.MustEval(`() => window.AuraConfigState.isDirty()`).Bool() {
		t.Fatal("simulated autofill must not create a config draft")
	}
	if got := page.MustEval(`() => window.AuraConfigState.get('provider.api_key', {saved: true})`).String(); got != "••••••••" {
		t.Fatal("autofill must not replace the saved provider key")
	}
	if got := page.MustEval(`() => JSON.stringify(window.AuraConfigState.buildPatch())`).String(); strings.Contains(got, "simulated-password-manager-value") {
		t.Fatal("autofilled value must not appear in the config patch")
	}
	page.MustElement("#api-key").MustFocus()
	page.Keyboard.MustType(input.KeyI, input.KeyN, input.KeyT, input.KeyE, input.KeyN, input.KeyT, input.KeyI, input.KeyO, input.KeyN, input.KeyA, input.KeyL, input.Minus, input.KeyT, input.KeyE, input.KeyS, input.KeyT, input.Minus, input.KeyK, input.KeyE, input.KeyY)
	page.MustElement("#secret-dialog").MustFocus()
	page.Keyboard.MustType(input.KeyI, input.KeyN, input.KeyT, input.KeyE, input.KeyN, input.KeyT, input.KeyI, input.KeyO, input.KeyN, input.KeyA, input.KeyL, input.Minus, input.KeyD, input.KeyI, input.KeyA, input.KeyL, input.KeyO, input.KeyG, input.Minus, input.KeyV, input.KeyA, input.KeyL, input.KeyU, input.KeyE)
	if got := page.MustEval(`() => window.AuraConfigState.buildPatch().provider.api_key`).String(); got != "intentional-test-key" {
		t.Fatalf("intentional provider replacement = %q, want typed test value", got)
	}
	if got := page.MustEval(`() => window.AuraConfigState.getUserEnteredSecret(document.getElementById('secret-dialog'))`).String(); got != "intentional-dialog-value" {
		t.Fatalf("intentional dialog value = %q, want typed test value", got)
	}
	page.MustEval(`() => { document.getElementById('api-key').value = 'simulated-autofill-after-typing'; }`)
	page.MustElement("#api-key").MustFocus()
	page.Keyboard.MustType(input.KeyX)
	if got := page.MustEval(`() => window.AuraConfigState.buildPatch().provider.api_key`).String(); got != "x" {
		t.Fatalf("typing after an eventless autofill must discard its stale prefix, got a %d-byte value", len(got))
	}
	page.MustEval(`() => window.AuraConfigState.discard()`)
	page.MustEval(`() => {
		const input = document.getElementById('api-key');
		input.value = 'late-autofill-after-discard';
		input.dispatchEvent(new Event('input', {bubbles: true}));
		input.dispatchEvent(new Event('change', {bubbles: true}));
	}`)
	if page.MustEval(`() => window.AuraConfigState.isDirty()`).Bool() {
		t.Fatal("late autofill after discard must not restore the dirty state")
	}
	if got := page.MustEval(`() => window.AuraConfigState.get('provider.api_key')`).String(); got != "••••••••" {
		t.Fatal("discard must restore the saved provider key")
	}
	page.MustEval(`() => { document.getElementById('api-key').value = ''; }`)
	page.MustElement("#api-key").MustFocus()
	page.Keyboard.MustType(input.Backspace)
	if err := page.Keyboard.Press(input.ControlLeft); err != nil {
		t.Fatal(err)
	}
	page.Keyboard.MustType(input.KeyA, input.KeyC)
	if err := page.Keyboard.Release(input.ControlLeft); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`() => document.getElementById('api-key').addEventListener('beforeinput', event => { if (event.data === 'z') event.preventDefault(); }, {once:true})`)
	page.Keyboard.MustType(input.KeyZ)
	page.MustEval(`async () => {
		await new Promise(resolve => setTimeout(resolve, 10));
		const input = document.getElementById('api-key');
		input.value = 'simulated-autofill-after-cancelled-beforeinput';
		input.dispatchEvent(new Event('change', {bubbles:true}));
	}`)
	if got := page.MustEval(`() => ({dirty: window.AuraConfigState.isDirty(), value: document.getElementById('api-key').value, secret: window.AuraConfigState.getUserEnteredSecret(document.getElementById('api-key'))})`).Map(); got["dirty"].Bool() || got["value"].Str() != "" || got["secret"].Str() != "" {
		t.Fatalf("cancelled beforeinput or command keys authorized a later autofill: dirty=%v valueBytes=%d secretBytes=%d", got["dirty"].Bool(), len(got["value"].Str()), len(got["secret"].Str()))
	}
	page.MustEval(`() => {
		Object.defineProperty(navigator, 'userAgentData', {configurable:true, value:{mobile:true}});
		document.getElementById('api-key').value = 'mobile-autofill-prefix';
	}`)
	page.MustInsertText("q")
	if got := page.MustEval(`() => ({value: document.getElementById('api-key').value, secret: window.AuraConfigState.getUserEnteredSecret(document.getElementById('api-key'))})`).Map(); got["value"].Str() != "q" || got["secret"].Str() != "q" {
		t.Fatalf("mobile text input retained an autofilled prefix: valueBytes=%d secretBytes=%d", len(got["value"].Str()), len(got["secret"].Str()))
	}

	page.MustEval(`() => {
		const input = document.getElementById('port');
		input.value = '70000';
		input.dispatchEvent(new Event('input', {bubbles: true}));
	}`)
	if page.MustEval(`() => window.AuraConfigState.validate().valid`).Bool() {
		t.Fatal("70000 must fail the configured port rule")
	}

	page.MustEval(`() => window.AuraConfigState.discard()`)
	if got := page.MustElement("#port").MustProperty("value").String(); got != "8080" {
		t.Fatalf("discarded DOM value = %q, want 8080", got)
	}
}

func TestConfigHeartbeatTimeWindowsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOrigin(t, "de", true) + "/config#heartbeat").Timeout(45 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `() => !!document.querySelector('.hb-night-card select')`)
	if err := (proto.AccessibilityEnable{}).Call(page); err != nil {
		t.Fatal(err)
	}
	for _, window := range []struct{ key, name, help string }{
		{"day", "Tag-Zeitfenster", "Tageszeitfenster"},
		{"night", "Nacht-Zeitfenster", "Nachtzeitfenster"},
	} {
		for _, field := range []struct{ key, name string }{{"start", "Beginn"}, {"end", "Ende"}, {"interval", "Intervall"}} {
			path := "heartbeat." + window.key + "_time_window." + field.key
			control := page.MustElement(`[data-path="` + path + `"]`)
			control.MustFocus()
			if !control.MustEval(`function(){ return this === document.activeElement && !this.disabled && this.getClientRects().length > 0 }`).Bool() {
				t.Fatalf("%s cannot receive focus", path)
			}
			desc, err := control.Describe(0, false)
			if err != nil {
				t.Fatal(err)
			}
			tree, err := proto.AccessibilityGetPartialAXTree{BackendNodeID: desc.BackendNodeID}.Call(page)
			if err != nil {
				t.Fatal(err)
			}
			var name, help string
			for _, node := range tree.Nodes {
				if node.BackendDOMNodeID == desc.BackendNodeID && !node.Ignored && node.Name != nil && node.Description != nil {
					name, help = node.Name.Value.Str(), node.Description.Value.Str()
				}
			}
			if strings.Join(strings.Fields(name), " ") != window.name+" "+field.name || !strings.Contains(help, window.help) {
				t.Errorf("%s accessibility name %q, help %q", path, name, help)
			}
		}
	}
}

func TestConfigUnknownLearningModeRoundTripsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	unknownMode := `legacy" data-mode-probe="injected <legacy>`
	unknownImportanceMode := "legacy_importance_mode"
	origin := configRefreshFixtureOriginWith(t, "en", false, func(configuration map[string]any) {
		agent := configuration["agent"].(map[string]any)
		agent["auto_learning"] = map[string]any{"enabled": true, "mode": unknownMode}
		agent["importance_scoring"] = map[string]any{"enabled": true, "mode": unknownImportanceMode}
	})
	page := newSmokeBrowser(t).MustPage(origin + "/config#agent")
	page = page.Timeout(30 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `() => !!document.querySelector('[data-path="agent.auto_learning.mode"]')`)

	if got := page.MustEval(`unknown => {
		const select = document.querySelector('[data-path="agent.auto_learning.mode"]');
		const option = [...select.options].find(item => item.value === unknown);
		return {value: select.value, text: option?.textContent || '', hasInjectedNode: !!document.querySelector('[data-mode-probe="injected"]')};
	}`, unknownMode).Map(); got["value"].Str() != unknownMode || got["text"].Str() != unknownMode || got["hasInjectedNode"].Bool() {
		t.Fatalf("unknown learning mode was not safely preserved in the select: valueBytes=%d textBytes=%d injectedNode=%v", len(got["value"].Str()), len(got["text"].Str()), got["hasInjectedNode"].Bool())
	}

	page.MustEval(`() => {
		window.configPatches = [];
		const originalFetch = window.fetch.bind(window);
		window.fetch = (url, options = {}) => {
			if (String(url) === '/api/config' && options.method === 'PUT') window.configPatches.push(JSON.parse(options.body));
			return originalFetch(url, options);
		};
	}`)
	page.MustEval(`() => document.querySelector('[data-path="agent.debug_mode"]').click()`)
	if !page.MustEval(`() => AuraConfigState.dirtyPaths().includes('agent.debug_mode')`).Bool() {
		t.Fatal("unrelated agent setting did not enter the config draft")
	}
	if !page.MustEval(`async () => await saveConfig()`).Bool() {
		t.Fatal("unrelated config save failed")
	}
	if !page.MustEval(`expected => configPatches.length === 1 && !Object.prototype.hasOwnProperty.call(configPatches[0].agent || {}, 'auto_learning') && !Object.prototype.hasOwnProperty.call(configPatches[0].agent || {}, 'importance_scoring') && configData.agent.auto_learning.mode === expected.auto && configData.agent.importance_scoring.mode === expected.importance && document.querySelector('[data-path="agent.auto_learning.mode"]').value === expected.auto && document.querySelector('[data-path="agent.importance_scoring.mode"]').value === expected.importance`, map[string]string{"auto": unknownMode, "importance": unknownImportanceMode}).Bool() {
		t.Fatal("unrelated save sent an implicit learning-mode replacement")
	}

	mode := page.MustElement(`[data-path="agent.auto_learning.mode"]`)
	mode.MustSelect(mode.MustElement(`option[value="log_only"]`).MustText())
	if !page.MustEval(`() => AuraConfigState.dirtyPaths().includes('agent.auto_learning.mode')`).Bool() {
		t.Fatal("deliberate supported mode selection did not enter the config draft")
	}
	if !page.MustEval(`async () => await saveConfig()`).Bool() {
		t.Fatal("explicit learning-mode save failed")
	}
	if !page.MustEval(`expected => configPatches.length === 2 && configPatches[1].agent?.auto_learning?.mode === 'log_only' && !Object.prototype.hasOwnProperty.call(configPatches[1].agent || {}, 'importance_scoring') && configData.agent.auto_learning.mode === 'log_only' && configData.agent.importance_scoring.mode === expected && document.querySelector('[data-path="agent.auto_learning.mode"]').value === 'log_only'`, unknownImportanceMode).Bool() {
		t.Fatal("deliberate supported mode selection was not sent in the config patch")
	}
}

func TestSecretsStandaloneExplicitInputBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage("about:blank")
	defer page.MustClose()
	page.MustSetDocumentContent(`<input id="secret" type="password" autocomplete="off">`)
	if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "js/shared/explicit-secret-input.js"))); err != nil {
		t.Fatalf("load explicit input guard: %v", err)
	}
	if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "cfg/secrets.js"))); err != nil {
		t.Fatalf("load standalone Secrets module: %v", err)
	}
	page.MustEval(`() => window.AuraSecretInput.bind(document.getElementById('secret'))`)
	page.MustEval(`() => { document.getElementById('secret').value = 'simulated-password-manager-value'; }`)
	if got := page.MustEval(`() => secretsUserEnteredValue(document.getElementById('secret'))`).String(); got != "" {
		t.Fatalf("standalone Secrets guard accepted an autofilled value (%d bytes)", len(got))
	}
	page.MustElement("#secret").MustFocus()
	page.Keyboard.MustType(input.KeyT, input.KeyY, input.KeyP, input.KeyE, input.KeyD)
	if got := page.MustEval(`() => secretsUserEnteredValue(document.getElementById('secret'))`).String(); got != "typed" {
		t.Fatalf("standalone Secrets guard rejected intentional entry (%d bytes)", len(got))
	}
	page.MustEval(`() => { document.getElementById('secret').value = 'changed-without-an-input-event'; }`)
	page.Keyboard.MustType(input.KeyX)
	if got := page.MustEval(`() => secretsUserEnteredValue(document.getElementById('secret'))`).String(); got != "x" {
		t.Fatalf("standalone Secrets guard retained an eventless autofill prefix (%d bytes)", len(got))
	}
	page.MustEval(`() => {
		Object.defineProperty(navigator, 'userAgentData', {configurable:true, value:{mobile:true}});
		document.getElementById('secret').value = 'mobile-autofill-prefix';
	}`)
	page.MustInsertText("m")
	if got := page.MustEval(`() => secretsUserEnteredValue(document.getElementById('secret'))`).String(); got != "m" {
		t.Fatalf("standalone Secrets guard rejected mobile text entry or retained its autofill prefix (%d bytes)", len(got))
	}
}

func TestConfigAutofillAndLateEventsDoNotDirtyTailscaleBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := browser.MustPage(configRefreshFixtureOrigin(t, "de", false) + "/config#overview")
	page = page.Timeout(30 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `() => !!document.querySelector('.pw-overview-card')`)
	page.MustEval(`async () => { await selectSection('tailscale', {scrollBehavior:'auto'}); resetDirtySnapshot(); }`)
	page.MustEval(`() => {
		const field = document.getElementById('ts-api-key-input');
		field.value = 'simulated-password-manager-value';
		field.dispatchEvent(new Event('input', {bubbles:true}));
		field.dispatchEvent(new Event('change', {bubbles:true}));
	}`)
	autofillState := page.MustEval(`() => ({dirty: AuraConfigState.isDirty(), paths: AuraConfigState.dirtyPaths(), count: document.getElementById('saveChangeCount').textContent, visible: document.getElementById('saveChangeCount').classList.contains('visible'), saveDisabled: document.getElementById('btnSave').disabled})`).Map()
	if autofillState["dirty"].Bool() || autofillState["visible"].Bool() || !autofillState["saveDisabled"].Bool() {
		t.Fatalf("an autofilled Tailscale key must not show a save draft: %v", autofillState)
	}
	page.MustElement("#ts-api-key-input").MustFocus()
	page.Keyboard.MustType(input.KeyI, input.KeyN, input.KeyT, input.KeyE, input.KeyN, input.KeyT, input.KeyI, input.KeyO, input.KeyN, input.KeyA, input.KeyL, input.Minus, input.KeyT, input.KeyE, input.KeyS, input.KeyT, input.Minus, input.KeyK, input.KeyE, input.KeyY)
	state := page.MustEval(`() => ({dirty: AuraConfigState.isDirty(), text: document.getElementById('saveChangeCount').textContent, label: document.querySelector('#ts-api-key-input').closest('.field-group').querySelector('.field-label').textContent.trim()})`).Map()
	if !state["dirty"].Bool() || !strings.Contains(state["text"].Str(), "1 geändertes Feld") || !strings.Contains(state["text"].Str(), state["label"].Str()) {
		t.Fatalf("intentional Tailscale replacement should name one changed field: %v", state)
	}
	page.MustEval(`() => {
		AuraConfigState.discard();
		const field = document.getElementById('ts-api-key-input');
		field.value = 'late-autofill-after-discard';
		field.dispatchEvent(new Event('input', {bubbles:true}));
		field.dispatchEvent(new Event('change', {bubbles:true}));
	}`)
	if page.MustEval(`() => AuraConfigState.isDirty() || document.getElementById('saveChangeCount').classList.contains('visible') || !document.getElementById('btnSave').disabled || document.getElementById('ts-api-key-input').value !== ''`).Bool() {
		t.Fatal("late Tailscale autofill after discard must be removed without restoring the warning")
	}
}

func TestConfigAutofillLateChangeDoesNotDirtyLDAPBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOrigin(t, "de", false) + "/config#overview")
	page = page.Timeout(30 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `() => !!document.querySelector('.pw-overview-card')`)
	page.MustEval(`async () => { await selectSection('ldap', {scrollBehavior:'auto'}); resetDirtySnapshot(); }`)
	if !page.MustEval(`() => {
		const field = document.getElementById('ldap-password');
		return !!field && field.type === 'password' && !AuraConfigState.isDirty() && document.getElementById('btnSave').disabled;
	}`).Bool() {
		t.Fatal("LDAP password fixture should be clean before the delayed autofill")
	}
	page.MustEval(`async () => {
		const field = document.getElementById('ldap-password');
		field.focus();
		await new Promise(resolve => setTimeout(resolve, 25));
		field.value = 'synthetic-late-autofill';
		await new Promise(resolve => setTimeout(resolve, 25));
		field.dispatchEvent(new Event('change', {bubbles:true}));
	}`)
	if !page.MustEval(`() => {
		const field = document.getElementById('ldap-password');
		return !AuraConfigState.isDirty() && !AuraConfigState.dirtyPaths().some(path => path === 'ldap.bind_password') &&
			field.value === '' && document.getElementById('saveChangeCount').classList.contains('visible') === false &&
			document.getElementById('btnSave').disabled;
	}`).Bool() {
		t.Fatal("a delayed password-field change must be discarded without exposing or saving its value")
	}
}

func TestConfigDeviceToLDAPLateChangesPreserveIntentionalEditsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	fixture := configRefreshFixtureOriginWith(t, "de", false, func(configuration map[string]any) {
		ldap := configuration["ldap"].(map[string]any)
		ldap["bind_dn"] = "uid=fixture-admin,ou=system,dc=fixture"
		ldap["user_search_base"] = "ou=users,dc=fixture"
	})
	page := newSmokeBrowser(t).MustPage(fixture + "/config#overview")
	page = page.Timeout(30 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `() => !!document.querySelector('.pw-overview-card')`)
	page.MustEval(`() => {
		const realFetch = window.fetch.bind(window);
		window.fetch = (input, options) => String(input).split('?')[0] === '/api/devices'
			? Promise.resolve(new Response('[]', {status:200, headers:{'Content-Type':'application/json'}}))
			: realFetch(input, options);
		window.__configRenderedSection = '';
		document.addEventListener('cfg:section-rendered', event => { window.__configRenderedSection = event.detail.key; });
	}`)

	for _, layout := range []struct {
		name   string
		width  int
		mobile bool
	}{
		{name: "desktop", width: 1280},
		{name: "mobile", width: 390, mobile: true},
	} {
		page.MustSetViewport(layout.width, 844, 1, layout.mobile)
		if got := page.MustEval(`() => ({width:window.innerWidth, drawer:window.matchMedia('(max-width: 899px)').matches})`).Map(); got["width"].Int() != layout.width || got["drawer"].Bool() != layout.mobile {
			t.Fatalf("%s viewport did not use the requested layout: %v", layout.name, got)
		}
		openSection := func(testT *testing.T, section string) {
			testT.Helper()
			if layout.mobile {
				page.MustElement("#cfg-hamburger").MustClick()
				waitForJSBool(testT, page, `() => document.getElementById('cfg-hamburger').getAttribute('aria-expanded') === 'true'`)
			}
			page.MustEval(`key => {
				const item = document.querySelector('#sidebar .sidebar-item[data-section="' + key + '"]');
				if (!item) throw new Error('section navigation item is missing');
				const group = item.closest('.sidebar-group');
				if (group?.classList.contains('collapsed')) group.querySelector('.sidebar-group-header')?.click();
				window.__configRenderedSection = '';
				item.click();
			}`, section)
			deadline := time.Now().Add(5 * time.Second)
			var active, debugState string
			for time.Now().Before(deadline) {
				debugState = page.MustEval(`() => JSON.stringify({
					active: document.querySelector('#sidebar .sidebar-item.active')?.dataset.section || '',
					rendered: window.__configRenderedSection || '',
					dirty: AuraConfigState.isDirty(),
					dialog: !!document.querySelector('.pw-unsaved-overlay'),
					hash: location.hash,
				})`).Str()
				active = page.MustEval(`() => document.querySelector('#sidebar .sidebar-item.active')?.dataset.section || ''`).Str()
				rendered := page.MustEval(`() => window.__configRenderedSection || ''`).Str()
				if active == section && rendered == section {
					return
				}
				time.Sleep(25 * time.Millisecond)
			}
			testT.Fatalf("%s navigation stalled for %q: active=%q state=%s", layout.name, section, active, debugState)
		}

		t.Run(layout.name, func(t *testing.T) {
			openSection(t, "devices")
			waitForJSBool(t, page, `() => !!document.querySelector('.devices-list-card')`)
			openSection(t, "ldap")
			waitForJSBool(t, page, `() => !!document.getElementById('ldap-password') && !!document.querySelector('[data-path="ldap.bind_dn"]')`)
			page.MustEval(`() => { AuraConfigState.discard(); resetDirtySnapshot(); }`)

			// Simulate a password manager changing the newly displayed field well after render.
			page.MustEval(`async () => {
				const field = document.getElementById('ldap-password');
				field.focus();
				await new Promise(resolve => setTimeout(resolve, 1750));
				field.value = 'synthetic-late-autofill';
				field.dispatchEvent(new Event('change', {bubbles:true}));
			}`)
			if !page.MustEval(`() => {
				const field = document.getElementById('ldap-password');
				const patch = cfgDraftPatch(['ldap']).ldap || {};
				return field.value === '' && !AuraConfigState.isDirty() && AuraConfigState.dirtyPaths().length === 0 &&
					!Object.prototype.hasOwnProperty.call(patch, 'bind_password') && document.getElementById('btnSave').disabled;
			}`).Bool() {
				t.Fatalf("%s delayed password autofill must not create a draft", layout.name)
			}

			bindDN := page.MustElement(`[data-path="ldap.bind_dn"]`)
			bindDN.MustFocus()
			if err := page.Keyboard.Press(input.ControlLeft); err != nil {
				t.Fatal(err)
			}
			page.Keyboard.MustType(input.KeyA)
			if err := page.Keyboard.Release(input.ControlLeft); err != nil {
				t.Fatal(err)
			}
			page.MustInsertText("uid=synthetic-late-user,ou=people,dc=fixture")
			if !page.MustEval(`() => {
				const patch = cfgDraftPatch(['ldap']).ldap || {};
				return AuraConfigState.isDirty() && JSON.stringify(AuraConfigState.dirtyPaths()) === '["ldap.bind_dn"]' &&
					patch.bind_dn === 'uid=synthetic-late-user,ou=people,dc=fixture' && !Object.prototype.hasOwnProperty.call(patch, 'bind_password');
			}`).Bool() {
				t.Fatalf("%s late intentional Bind-DN entry should be the only LDAP draft", layout.name)
			}

			if err := page.Keyboard.Press(input.ControlLeft); err != nil {
				t.Fatal(err)
			}
			page.Keyboard.MustType(input.KeyA)
			if err := page.Keyboard.Release(input.ControlLeft); err != nil {
				t.Fatal(err)
			}
			page.Keyboard.MustType(input.Backspace)
			if !page.MustEval(`() => {
				const field = document.querySelector('[data-path="ldap.bind_dn"]');
				const patch = cfgDraftPatch(['ldap']).ldap || {};
				return field.value === '' && AuraConfigState.isDirty() && JSON.stringify(AuraConfigState.dirtyPaths()) === '["ldap.bind_dn"]' &&
					Object.prototype.hasOwnProperty.call(patch, 'bind_dn') && patch.bind_dn === '' && !Object.prototype.hasOwnProperty.call(patch, 'bind_password');
			}`).Bool() {
				t.Fatalf("%s clearing Bind-DN must persist the intentional empty value", layout.name)
			}
			page.MustEval(`() => AuraConfigState.discard()`)
			if !page.MustEval(`() => {
				return !AuraConfigState.isDirty() && document.getElementById('btnSave').disabled &&
					document.querySelector('[data-path="ldap.bind_dn"]').value === 'uid=fixture-admin,ou=system,dc=fixture' &&
					document.getElementById('ldap-password').value === '';
			}`).Bool() {
				t.Fatalf("%s discarding the synthetic LDAP draft should restore the saved fixture cleanly", layout.name)
			}
		})
	}
}

func TestConfigPrecisionWorkspaceBrowserMatrix(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the headless browser smoke test")
	}

	translations := map[string]string{}
	for _, file := range []string{"lang/config/en.json", "lang/config/common/en.json", "lang/config/sections/en.json"} {
		var bundle map[string]string
		if err := json.Unmarshal(mustReadUIFile(t, file), &bundle); err != nil {
			t.Fatalf("parse English config translations from %s: %v", file, err)
		}
		for key, value := range bundle {
			translations[key] = value
		}
	}
	i18n, err := json.Marshal(translations)
	if err != nil {
		t.Fatalf("marshal config translations: %v", err)
	}
	css := strings.Join([]string{
		normalizeAssetText(mustReadUIFile(t, "shared-variables.css")),
		normalizeAssetText(mustReadUIFile(t, "shared-components.css")),
		normalizeAssetText(mustReadUIFile(t, "shared-utilities.css")),
		normalizeAssetText(mustReadUIFile(t, "css/tokens.css")),
		normalizeAssetText(mustReadUIFile(t, "css/enhancements.css")),
		normalizeAssetText(mustReadUIFile(t, "css/config.css")),
		normalizeAssetText(mustReadUIFile(t, "css/precision-workspace.css")),
		normalizeAssetText(mustReadUIFile(t, "css/precision-pages.css")),
		normalizeAssetText(mustReadUIFile(t, "css/config-workspace.css")),
	}, "\n")
	html := fmt.Sprintf(`<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>%s</style></head>
	<body class="pw-page" data-workspace-page="config" data-density="comfortable">
	<header class="app-header" data-app-header><div class="header-left"><button id="cfg-hamburger" class="hamburger-btn cfg-hamburger">☰</button><a class="logo"><span class="logo-icon"></span><span class="logo-wordmark-accent">AURA</span><span class="logo-wordmark-base">GO</span><span class="logo-subtitle">Configuration</span></a></div><div class="header-actions"><button id="cfg-restart-btn" class="btn-header cfg-restart-btn">Restart</button><button id="pw-density-toggle" class="pw-density-toggle" aria-pressed="false" data-pw-density-toggle><svg viewBox="0 0 24 24"><path d="M4 5h16v5H4zM4 14h16v5H4z"/></svg><span data-pw-density-label>Comfortable</span></button></div></header>
	<div class="cfg-layout" id="main-content"><div id="sidebar-backdrop" class="sidebar-backdrop"></div><div class="cfg-sidebar" id="sidebar"></div><main class="cfg-content" id="content"></main></div>
	<div class="save-bar"><div class="pw-save-context"><strong id="saveSection"></strong><span id="saveChangeCount"></span><span id="saveValidation"></span></div><span id="changesPill" class="changes-pill">Unsaved</span><span id="saveStatus"></span><button id="btnSave" class="btn-save" disabled>Save</button></div>
	<script>window.I18N=%s;window.I18N_META={};window.SYSTEM_LANG='en';window.AURAGO_BUILD_VERSION='test';window.t=(key)=>window.I18N[key]||key;
	window.fetch=async(input)=>{const url=String(input);const payload=url.includes('/api/config/schema')?[{key:'server',yaml_key:'server',type:'object',children:[{key:'server.port',yaml_key:'port',type:'int'},{key:'server.debug_mode',yaml_key:'debug_mode',type:'bool'}]}]:url.includes('/api/config')?{server:{port:8080,debug_mode:false}}:url.includes('/api/vault/status')?{exists:true}:url.includes('/api/providers')?[]:url.includes('/api/personalities')?{personalities:[]}:url.includes('/api/runtime')?{runtime:{},features:{}}:{};return{ok:true,status:200,redirected:false,url,headers:{get:()=> 'application/json'},json:async()=>structuredClone(payload),text:async()=>JSON.stringify(payload)};};</script>
	</body></html>`, css, i18n)

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("<!doctype html><title>fixture</title>"))
	}))
	defer server.Close()
	browser := newSmokeBrowser(t)
	page := browser.MustPage(server.URL)
	defer page.MustClose()
	page.MustSetDocumentContent(html)
	for _, script := range []string{"js/config/catalog.js", "js/config/state.js", "js/config/feedback.js", "js/config/actions.js", "cfg/form-builder.js", "js/config/utils.js", "js/precision/workspace.js", "js/config/presentation.js", "js/config/section_state.js", "js/config/main.js"} {
		if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, script))); err != nil {
			t.Fatalf("load %s: %v", script, err)
		}
	}
	waitForJSBool(t, page, `() => document.querySelectorAll('.pw-overview-card').length >= 10`)
	iconState := page.MustEval(`() => {
		const icons = [...document.querySelectorAll('.sidebar-item .config-sidebar-icon-sprite')];
		const inlineIcons = [...document.querySelectorAll('.sidebar-item .config-sidebar-icon-svg use')];
		const symbolSprite = document.getElementById('config-sidebar-icon-symbols');
		const firstBox = icons[0] ? icons[0].getBoundingClientRect() : null;
		return {
			icons: icons.length,
			inlineIcons: inlineIcons.length,
			sidebarItems: document.querySelectorAll('.sidebar-item').length,
			hasSymbolSprite: !!symbolSprite,
			firstIconVisible: !!firstBox && firstBox.width >= 20 && firstBox.height >= 20,
			firstUseTarget: inlineIcons[0] ? inlineIcons[0].getAttribute('href') : '',
		};
	}`).Map()
	iconCount := iconState["icons"].Int()
	if iconCount == 0 || iconState["inlineIcons"].Int() != iconCount || iconState["sidebarItems"].Int() != iconCount || !iconState["hasSymbolSprite"].Bool() || !iconState["firstIconVisible"].Bool() {
		t.Fatalf("config sidebar icons are not render-safe: %+v", iconState)
	}
	if got := iconState["firstUseTarget"].String(); got != "#config-sidebar-icon-overview" {
		t.Fatalf("first config sidebar icon target = %q, want overview symbol", got)
	}

	viewports := []struct{ width, height int }{{1920, 1080}, {1440, 900}, {1024, 768}, {768, 1024}, {390, 844}}
	for _, theme := range []string{"dark", "light", "system"} {
		for _, viewport := range viewports {
			page.MustSetViewport(viewport.width, viewport.height, 1, viewport.width <= 390)
			page.MustEval(`theme => { document.documentElement.dataset.theme = theme === 'system' ? 'dark' : theme; document.body.dataset.theme = theme === 'system' ? 'dark' : theme; }`, theme)
			layout := page.MustEval(`() => {
				const content = document.querySelector('.cfg-content');
				const header = document.querySelector('.app-header');
				const sidebar = document.querySelector('.cfg-sidebar');
				const filler = document.createElement('div');
				filler.style.height = '2000px';
				content.append(filler);
				const before = {header: header.getBoundingClientRect().top, sidebar: sidebar.getBoundingClientRect().top};
				content.scrollTop = 240;
				return {
					overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
					pageScroll: document.scrollingElement.scrollHeight > window.innerHeight + 1,
					contentScroll: content.scrollTop > 0,
					documentScroll: document.scrollingElement.scrollTop,
					headerMoved: Math.abs(header.getBoundingClientRect().top - before.header) > 1,
					sidebarMoved: Math.abs(sidebar.getBoundingClientRect().top - before.sidebar) > 1,
					font: parseFloat(getComputedStyle(document.querySelector('.sidebar-item')).fontSize),
				};
			}`).Map()
			if layout["overflow"].Bool() {
				t.Fatalf("horizontal overflow at %s %dx%d", theme, viewport.width, viewport.height)
			}
			if layout["pageScroll"].Bool() || !layout["contentScroll"].Bool() || layout["documentScroll"].Num() != 0 || layout["headerMoved"].Bool() || layout["sidebarMoved"].Bool() {
				t.Fatalf("workspace shell scrolled at %s %dx%d", theme, viewport.width, viewport.height)
			}
			if layout["font"].Num() < 13 {
				t.Fatalf("sidebar font too small at %s %dx%d: %v", theme, viewport.width, viewport.height, layout["font"])
			}
			screenshot := page.MustScreenshot()
			if artifactDir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); artifactDir != "" {
				if err := os.MkdirAll(artifactDir, 0o755); err != nil {
					t.Fatalf("create browser artifact directory: %v", err)
				}
				name := fmt.Sprintf("config-%s-%dx%d.png", theme, viewport.width, viewport.height)
				if err := os.WriteFile(filepath.Join(artifactDir, name), screenshot, 0o644); err != nil {
					t.Fatalf("write browser screenshot: %v", err)
				}
			}
		}
	}

	page.MustSetViewport(1440, 900, 1, false)
	page.MustElement("#pw-density-toggle").MustClick()
	if got := page.MustEval(`() => document.body.dataset.density`).String(); got != "compact" {
		t.Fatalf("density = %q, want compact", got)
	}
	page.MustElement("#sidebarSearchInput").MustInput("port")
	waitForJSBool(t, page, `() => document.querySelector('[data-section="server"]').dataset.searchTarget === 'server.port'`)
	page.MustEval(`() => {
		const style = document.createElement('style');
		style.textContent = '#content > .cfg-section { min-height: 2000px; }';
		document.head.append(style);
		document.getElementById('content').scrollTop = 240;
	}`)
	// The fixture serves no section modules; a missing renderer now shows an error box, so use the generic one.
	page.MustEval(`() => { delete SECTION_MODULES.server; document.querySelector('[data-section="server"]').click(); }`)
	waitForJSBool(t, page, `() => location.hash === '#server' && !!document.querySelector('[data-path="server.port"]')`)
	if got := page.MustEval(`() => document.getElementById('content').scrollTop`).Int(); got != 0 {
		t.Fatalf("section navigation scrollTop = %d, want 0", got)
	}
	if !page.MustEval(`() => !!document.querySelector('.pw-advanced [data-path="server.debug_mode"]')`).Bool() {
		t.Fatal("advanced server field was not moved into the disclosure")
	}
	page.MustEval(`() => { const input=document.querySelector('[data-path="server.port"]'); input.value='9090'; input.dispatchEvent(new Event('input',{bubbles:true})); }`)
	waitForJSBool(t, page, `() => window.AuraConfigState.isDirty() && document.getElementById('cfg-restart-btn').getAttribute('aria-disabled') === 'true'`)
	page.MustEval(`() => { window.__testRan=false; const button=document.createElement('button'); button.id='server-test-btn'; button.textContent='Test'; button.addEventListener('click',()=>window.__testRan=true); document.getElementById('content').appendChild(button); }`)
	waitForJSBool(t, page, `() => document.getElementById('server-test-btn').getAttribute('aria-disabled') === 'true'`)
	page.MustElement("#server-test-btn").MustClick()
	if page.MustEval(`() => window.__testRan`).Bool() {
		t.Fatal("dirty test action was allowed to run")
	}
	page.MustElement(".pw-overview-nav").MustClick()
	waitForJSBool(t, page, `() => !!document.getElementById('cfg-unsaved-decision')`)
	page.MustEval(`() => document.querySelector('[data-decision="discard"]').click()`)
	waitForJSBool(t, page, `() => location.hash === '#overview' && !window.AuraConfigState.isDirty()`)
	page.MustEval(`() => {
		window.__modalTestRan=false;
		const modal=document.createElement('div');
		modal.className='modal-overlay is-hidden';
		modal.innerHTML='<input id="sqlconn-field-name"><input id="sqlconn-field-database"><button id="sqlconn-test-btn">Test</button>';
		document.body.appendChild(modal);
		document.getElementById('sqlconn-test-btn').addEventListener('click',()=>window.__modalTestRan=true);
		document.getElementById('sqlconn-field-name').value='Saved connection';
		document.getElementById('sqlconn-field-database').value='aurago';
		modal.classList.remove('is-hidden');
	}`)
	waitForJSBool(t, page, `() => document.getElementById('sqlconn-test-btn').getAttribute('aria-disabled') === 'false'`)
	page.MustEval(`() => { document.getElementById('sqlconn-field-name').value='Unsaved rename'; document.getElementById('sqlconn-test-btn').click(); }`)
	if page.MustEval(`() => window.__modalTestRan`).Bool() {
		t.Fatal("modified modal test action was allowed to run")
	}
}

func TestConfigPrecisionWorkspaceNavigationAndDensityMarkers(t *testing.T) {
	t.Parallel()

	html := normalizeAssetText(mustReadUIFile(t, "config.html")) + " " + normalizeAssetText(mustReadUIFile(t, "partials/app-header.html"))
	for _, marker := range []string{
		`{{template "app-header" .}}`,
		`id="pw-density-toggle"`,
		`data-pw-density-toggle`,
		`data-i18n-title="common.workspace_density_toggle"`,
		`aria-pressed="false"`,
	} {
		if !strings.Contains(html, marker) {
			t.Fatalf("config.html missing density control marker %q", marker)
		}
	}

	mainJS := normalizeAssetText(mustReadUIFile(t, "js/config/main.js"))
	for _, marker := range []string{
		`const CONFIG_RECENT_KEY = 'aurago.config.recent.v1'`,
		`const CONFIG_ADVANCED_KEY = 'aurago.config.advanced.v1'`,
		`const CONFIG_RECENT_LIMIT = 6`,
		`function applyConfigDensity(`,
		`function renderConfigOverview(`,
		`function recordRecentSection(`,
		`function configSearchEntriesForSection(`,
		`function focusConfigField(`,
		`const CONFIG_SIDEBAR_ICON_SLOTS = Object.freeze({`,
		`function createConfigSidebarIcon(`,
		`createConfigSidebarIcon('overview')`,
		`createConfigSidebarIcon(s.key)`,
		`key === 'overview'`,
	} {
		if !strings.Contains(mainJS, marker) {
			t.Fatalf("config main.js missing Precision navigation marker %q", marker)
		}
	}
	if strings.Contains(mainJS, `CONFIG_DENSITY_KEY`) || strings.Contains(mainJS, `aurago.config.density.v1`) {
		t.Fatal("Config main.js must delegate all density-storage ownership to AuraPrecisionWorkspace")
	}
	workspaceJS := normalizeAssetText(mustReadUIFile(t, "js/precision/workspace.js"))
	for _, key := range []string{`aurago.workspace.density.v1`, `aurago.config.density.v1`} {
		if !strings.Contains(workspaceJS, key) {
			t.Errorf("workspace.js missing density ownership key %q", key)
		}
	}
}

// The config sidebar sprite keeps eleven columns and grows by whole rows once
// every cell is taken, so the cell of an existing slot never moves.
const (
	configSidebarIconColumns = 11
	configSidebarIconRows    = 12
	configSidebarIconCell    = 128
)

func TestConfigSidebarIconSpriteContract(t *testing.T) {
	t.Parallel()

	mainJS := normalizeAssetText(mustReadUIFile(t, "js/config/main.js"))
	css := normalizeAssetText(mustReadUIFile(t, "css/config-workspace.css"))
	sprite := normalizeAssetText(mustReadUIFile(t, "img/config-sidebar-icons.svg"))
	metadataBytes := mustReadUIFile(t, "img/config-sidebar-icons.json")

	for _, forbidden := range []string{
		`function configSectionIcon(`,
		`configSectionIcon(s.key)`,
		`<span class="icon" aria-hidden="true"><svg viewBox="0 0 24 24">`,
	} {
		if strings.Contains(mainJS, forbidden) {
			t.Fatalf("config sidebar must not use old generic inline SVG renderer %q", forbidden)
		}
	}

	for _, marker := range []string{
		fmt.Sprintf(`const CONFIG_SIDEBAR_ICON_GRID = Object.freeze({ columns: %d, rows: %d, cell: %d });`, configSidebarIconColumns, configSidebarIconRows, configSidebarIconCell),
		`const CONFIG_SIDEBAR_ICON_SLOTS = Object.freeze({`,
		`const CONFIG_SIDEBAR_ICON_SYMBOLS = Object.freeze({`,
		`function ensureConfigSidebarIconSymbols(`,
		`function createConfigSidebarIcon(`,
		`config-sidebar-icon-sprite config-icon-slot-`,
		`config-sidebar-icon-svg`,
		`createConfigSidebarIcon('overview')`,
		`createConfigSidebarIcon(s.key)`,
	} {
		if !strings.Contains(mainJS, marker) {
			t.Fatalf("config main.js missing sidebar sprite marker %q", marker)
		}
	}

	expectedKeys := expectedConfigSidebarIconKeys(t, mainJS)
	const spriteCapacity = configSidebarIconColumns * configSidebarIconRows
	if got := len(expectedKeys); got == 0 || got > spriteCapacity {
		t.Fatalf("expected config sidebar key count = %d, want 1..%d", got, spriteCapacity)
	}

	slotByKey := parseConfigSidebarIconSlots(t, mainJS)
	assertConfigIconCoverage(t, expectedKeys, slotByKey)
	symbolByKey := parseConfigSidebarIconSymbols(t, mainJS)
	if got, want := len(symbolByKey), len(expectedKeys); got != want {
		t.Fatalf("inline symbol map has %d icons, want %d", got, want)
	}
	for _, key := range expectedKeys {
		slot := slotByKey[key]
		column := slot % configSidebarIconColumns
		row := slot / configSidebarIconColumns
		svgMarker := fmt.Sprintf(`data-key="%s" data-slot="%d" transform="translate(%d %d)"`, key, slot, column*configSidebarIconCell, row*configSidebarIconCell)
		if !strings.Contains(sprite, svgMarker) {
			t.Fatalf("config sidebar SVG sprite missing exact cell marker %q", svgMarker)
		}
		// The sidebar renders the inline symbol; a missing entry draws a blank icon.
		symbol, ok := symbolByKey[key]
		if !ok || symbol == "" {
			t.Fatalf("CONFIG_SIDEBAR_ICON_SYMBOLS missing key %q", key)
		}
		cell := sprite[strings.Index(sprite, svgMarker):]
		if next := strings.Index(cell[len(svgMarker):], `class="cfg-icon-cell"`); next >= 0 {
			cell = cell[:len(svgMarker)+next]
		}
		if !strings.Contains(cell, symbol) {
			t.Fatalf("inline symbol for %q does not match its SVG sprite cell", key)
		}
		x := configIconSpritePercent(float64(column) * 100 / (configSidebarIconColumns - 1))
		y := configIconSpritePercent(float64(row) * 100 / (configSidebarIconRows - 1))
		cssMarker := fmt.Sprintf(`.pw-page[data-workspace-page="config"] .config-icon-slot-%d { background-position: %s %s; }`, slot, x, y)
		if !strings.Contains(css, cssMarker) {
			t.Fatalf("config workspace CSS missing exact slot marker %q", cssMarker)
		}
	}

	for _, marker := range []string{
		`.config-sidebar-icon-sprite`,
		`.config-sidebar-icon-symbols`,
		`.config-sidebar-icon-svg`,
		`.config-sidebar-icon-sprite:empty`,
		`background-image: url('/img/config-sidebar-icons.svg')`,
		fmt.Sprintf(`background-size: %d%% %d%%`, configSidebarIconColumns*100, configSidebarIconRows*100),
		`.pw-page[data-workspace-page="config"] .config-icon-slot-0 { background-position: 0% 0%; }`,
		fmt.Sprintf(`.pw-page[data-workspace-page="config"] .config-icon-slot-%d { background-position: 0%% %s; }`, (configSidebarIconRows-2)*configSidebarIconColumns, configIconSpritePercent(float64(configSidebarIconRows-2)*100/(configSidebarIconRows-1))),
		fmt.Sprintf(`.pw-page[data-workspace-page="config"] .config-icon-slot-%d { background-position: 0%% 100%%; }`, (configSidebarIconRows-1)*configSidebarIconColumns),
	} {
		if !strings.Contains(css, marker) {
			t.Fatalf("config workspace CSS missing sidebar sprite marker %q", marker)
		}
	}

	for _, marker := range []string{
		fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" width="%[1]d" height="%[2]d" viewBox="0 0 %[1]d %[2]d" role="img" aria-label="AuraGo config sidebar icon sprite">`, configSidebarIconColumns*configSidebarIconCell, configSidebarIconRows*configSidebarIconCell),
		`class="cfg-icon-cell"`,
		`data-key="overview"`,
		`data-key="danger_zone"`,
	} {
		if !strings.Contains(sprite, marker) {
			t.Fatalf("config sidebar SVG sprite missing marker %q", marker)
		}
	}
	assertConfigSidebarSpriteIsWellFormed(t, sprite)
	if got := strings.Count(sprite, `class="cfg-icon-cell"`); got != len(expectedKeys) {
		t.Fatalf("config sidebar SVG sprite has %d icon cells, want %d", got, len(expectedKeys))
	}

	var metadata struct {
		Grid struct {
			Columns  int `json:"columns"`
			Rows     int `json:"rows"`
			CellSize int `json:"cell_size"`
		} `json:"grid"`
		Icons []struct {
			Key        string `json:"key"`
			Slot       int    `json:"slot"`
			Column     int    `json:"column"`
			Row        int    `json:"row"`
			SourceType string `json:"source_type"`
			Source     string `json:"source"`
		} `json:"icons"`
	}
	if err := json.Unmarshal(metadataBytes, &metadata); err != nil {
		t.Fatalf("decode config sidebar sprite metadata: %v", err)
	}
	if metadata.Grid.Columns != configSidebarIconColumns || metadata.Grid.Rows != configSidebarIconRows || metadata.Grid.CellSize != configSidebarIconCell {
		t.Fatalf("metadata grid = %+v, want %dx%d cells of %d", metadata.Grid, configSidebarIconColumns, configSidebarIconRows, configSidebarIconCell)
	}
	if got := len(metadata.Icons); got != len(expectedKeys) {
		t.Fatalf("metadata has %d icons, want %d", got, len(expectedKeys))
	}

	metaByKey := make(map[string]struct {
		slot       int
		column     int
		row        int
		sourceType string
		source     string
	}, len(metadata.Icons))
	for _, icon := range metadata.Icons {
		if icon.Key == "" || icon.SourceType == "" || icon.Source == "" {
			t.Fatalf("metadata icon has incomplete attribution: %+v", icon)
		}
		if previous, exists := metaByKey[icon.Key]; exists {
			t.Fatalf("metadata key %q appears twice: %+v and %+v", icon.Key, previous, icon)
		}
		metaByKey[icon.Key] = struct {
			slot       int
			column     int
			row        int
			sourceType string
			source     string
		}{slot: icon.Slot, column: icon.Column, row: icon.Row, sourceType: icon.SourceType, source: icon.Source}
	}
	for _, key := range expectedKeys {
		slot := slotByKey[key]
		meta, ok := metaByKey[key]
		if !ok {
			t.Fatalf("metadata missing icon key %q", key)
		}
		column, row := slot%configSidebarIconColumns, slot/configSidebarIconColumns
		if meta.slot != slot || meta.column != column || meta.row != row {
			t.Fatalf("metadata for %q = slot %d column %d row %d, want slot %d column %d row %d", key, meta.slot, meta.column, meta.row, slot, column, row)
		}
	}
	for _, key := range []string{"docker", "github", "cloudflare_tunnel", "huggingface", "google_workspace", "telegram", "discord", "truenas", "grafana"} {
		if metaByKey[key].sourceType != "brand" {
			t.Fatalf("metadata source_type for brand icon %q = %q, want brand", key, metaByKey[key].sourceType)
		}
	}
}

// assertConfigSidebarSpriteIsWellFormed rejects XML errors and repeated
// attributes. Browsers drop the whole standalone sprite on either, while the
// inline HTML symbols silently keep the first value of a repeated attribute.
func assertConfigSidebarSpriteIsWellFormed(t *testing.T, sprite string) {
	t.Helper()
	decoder := xml.NewDecoder(strings.NewReader(sprite))
	for {
		token, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			return
		}
		if err != nil {
			t.Fatalf("config sidebar SVG sprite is not well-formed XML: %v", err)
		}
		start, ok := token.(xml.StartElement)
		if !ok {
			continue
		}
		seen := make(map[xml.Name]bool, len(start.Attr))
		for _, attr := range start.Attr {
			if seen[attr.Name] {
				line, _ := decoder.InputPos()
				t.Fatalf("config sidebar SVG sprite repeats attribute %q on <%s> at line %d", attr.Name.Local, start.Name.Local, line)
			}
			seen[attr.Name] = true
		}
	}
}

func expectedConfigSidebarIconKeys(t *testing.T, mainJS string) []string {
	t.Helper()
	start := strings.Index(mainJS, "const SECTIONS = [")
	end := strings.Index(mainJS, "const lang =")
	if start < 0 || end < 0 || end <= start {
		t.Fatal("config main.js missing parseable SECTIONS block")
	}
	sectionBlock := mainJS[start:end]
	keyPattern := regexp.MustCompile(`key:\s*'([a-z0-9_]+)'`)
	matches := keyPattern.FindAllStringSubmatch(sectionBlock, -1)
	keys := []string{"overview"}
	seen := map[string]bool{"overview": true}
	for _, match := range matches {
		key := match[1]
		if seen[key] {
			t.Fatalf("duplicate config section key %q in SECTIONS block", key)
		}
		seen[key] = true
		keys = append(keys, key)
	}
	return keys
}

func parseConfigSidebarIconSlots(t *testing.T, mainJS string) map[string]int {
	t.Helper()
	startMarker := "const CONFIG_SIDEBAR_ICON_SLOTS = Object.freeze({"
	start := strings.Index(mainJS, startMarker)
	if start < 0 {
		t.Fatal("config main.js missing CONFIG_SIDEBAR_ICON_SLOTS")
	}
	start += len(startMarker)
	end := strings.Index(mainJS[start:], "});")
	if end < 0 {
		t.Fatal("config main.js has unterminated CONFIG_SIDEBAR_ICON_SLOTS")
	}
	block := mainJS[start : start+end]
	slotPattern := regexp.MustCompile(`([a-z0-9_]+):\s*(\d+)`)
	matches := slotPattern.FindAllStringSubmatch(block, -1)
	if len(matches) == 0 {
		t.Fatal("config sidebar icon slot map is empty")
	}
	slotByKey := make(map[string]int, len(matches))
	for _, match := range matches {
		key := match[1]
		slot, err := strconv.Atoi(match[2])
		if err != nil {
			t.Fatalf("parse slot for %q: %v", key, err)
		}
		if previous, exists := slotByKey[key]; exists {
			t.Fatalf("icon key %q appears twice in slot map (%d and %d)", key, previous, slot)
		}
		slotByKey[key] = slot
	}
	return slotByKey
}

func parseConfigSidebarIconSymbols(t *testing.T, mainJS string) map[string]string {
	t.Helper()
	startMarker := "const CONFIG_SIDEBAR_ICON_SYMBOLS = Object.freeze({"
	start := strings.Index(mainJS, startMarker)
	if start < 0 {
		t.Fatal("config main.js missing CONFIG_SIDEBAR_ICON_SYMBOLS")
	}
	start += len(startMarker)
	end := strings.Index(mainJS[start:], "\n});")
	if end < 0 {
		t.Fatal("config main.js has unterminated CONFIG_SIDEBAR_ICON_SYMBOLS")
	}
	block := mainJS[start : start+end]
	entryPattern := regexp.MustCompile(`(?m)^\s+([a-z0-9_]+):\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'),?\s*$`)
	matches := entryPattern.FindAllStringSubmatch(block, -1)
	if len(matches) == 0 {
		t.Fatal("config sidebar inline symbol map is empty")
	}
	unescape := strings.NewReplacer(`\"`, `"`, `\'`, `'`)
	symbolByKey := make(map[string]string, len(matches))
	for _, match := range matches {
		key := match[1]
		if _, exists := symbolByKey[key]; exists {
			t.Fatalf("icon key %q appears twice in inline symbol map", key)
		}
		symbolByKey[key] = unescape.Replace(match[2] + match[3])
	}
	return symbolByKey
}

func assertConfigIconCoverage(t *testing.T, expectedKeys []string, slotByKey map[string]int) {
	t.Helper()
	if got, want := len(slotByKey), len(expectedKeys); got != want {
		t.Fatalf("slot map has %d icons, want %d", got, want)
	}
	usedSlots := make(map[int]string, len(slotByKey))
	for _, key := range expectedKeys {
		slot, ok := slotByKey[key]
		if !ok {
			t.Fatalf("slot map missing key %q", key)
		}
		if slot < 0 || slot >= len(expectedKeys) {
			t.Fatalf("slot for %q = %d, want 0..%d", key, slot, len(expectedKeys)-1)
		}
		if previous, exists := usedSlots[slot]; exists {
			t.Fatalf("slot %d is reused by %q and %q", slot, previous, key)
		}
		usedSlots[slot] = key
	}
}

func configIconSpritePercent(value float64) string {
	rounded := math.Round(value*1000000) / 1000000
	text := strconv.FormatFloat(rounded, 'f', 6, 64)
	text = strings.TrimRight(strings.TrimRight(text, "0"), ".")
	return text + "%"
}

func TestConfigWorkspaceDoesNotRestoreTabletIconRail(t *testing.T) {
	t.Parallel()

	css := normalizeAssetText(mustReadUIFile(t, "css/config-workspace.css"))
	if strings.Contains(css, "width: 60px") {
		t.Fatal("Precision Workspace must use the labeled drawer instead of a 60px tablet icon rail")
	}
	for _, marker := range []string{
		`.pw-overview-grid`,
		`.pw-overview-card`,
		`.pw-field-focus`,
	} {
		if !strings.Contains(css, marker) {
			t.Fatalf("config-workspace.css missing overview/density marker %q", marker)
		}
	}
	if !strings.Contains(normalizeAssetText(mustReadUIFile(t, "css/precision-pages.css")), `.pw-density-toggle`) {
		t.Fatal("precision-pages.css must own the shared density toggle styling")
	}
}

func TestConfigPrecisionActionGateCoversLegacyTestButtons(t *testing.T) {
	t.Parallel()

	html := normalizeAssetText(mustReadUIFile(t, "config.html"))
	if !strings.Contains(html, `/js/config/catalog.js`) {
		t.Fatal("config.html must load the versioned UI catalog before action gating")
	}

	catalog := normalizeAssetText(mustReadUIFile(t, "js/config/catalog.js"))
	for _, marker := range []string{`version: 1`, `actionRules`, `requiredPaths`, `credentialPaths`} {
		if !strings.Contains(catalog, marker) {
			t.Fatalf("config catalog missing %q", marker)
		}
	}

	actions := normalizeAssetText(mustReadUIFile(t, "js/config/actions.js"))
	for _, marker := range []string{
		`requiresSaved: true`,
		`MutationObserver`,
		`stopImmediatePropagation`,
		`autoEnhanceTestActions`,
		`cfg:section-rendered`,
		`function controlSnapshot(`,
		`containerSnapshot`,
		`requiredSelectors`,
	} {
		if !strings.Contains(actions, marker) {
			t.Fatalf("config action auto-gate missing %q", marker)
		}
	}
}

func TestConfigPrecisionTranslationsAreComplete(t *testing.T) {
	t.Parallel()

	locales := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	keys := []string{
		"config.common.clear",
		"config.refresh.settings",
		"config.refresh.operation",
		"config.refresh.connection",
		"config.refresh.credentials",
		"config.refresh.runtime",
		"config.refresh.model",
		"config.refresh.network",
		"config.refresh.language",
		"config.refresh.local_models",
		"config.unsaved_changes.save_and_continue",
		"config.precision.action_save_first",
		"config.precision.action_missing_fields",
		"config.precision.action_missing_credential",
		"config.precision.density_toggle",
		"config.precision.density_comfortable",
		"config.precision.density_compact",
		"config.precision.overview_title",
		"config.precision.overview_desc",
		"config.precision.overview_sections",
		"config.precision.workspace_label",
		"config.precision.recent_title",
		"config.precision.recent_empty",
		"config.precision.groups_title",
		"config.precision.restart_save_first",
		"config.precision.changed_fields",
		"config.precision.changed_field",
		"config.precision.validation_ready",
		"config.precision.validation_valid",
		"config.precision.validation_invalid",
		"config.precision.advanced_title",
		"config.precision.advanced_desc",
		"config.precision.validation_required",
		"config.precision.validation_number",
		"config.precision.validation_min",
		"config.precision.validation_max",
		"config.precision.validation_pattern",
		"config.precision.validation_option",
		"config.precision.validation_url",
		"config.feedback.running",
		"config.feedback.done",
		"config.feedback.failed",
		"config.feedback.runtime_only",
		"config.feedback.missing_fields",
		"config.feedback.missing_credential",
		"config.feedback.timeout",
		"config.status.off",
		"config.status.unconfigured",
		"config.status.checking",
		"config.status.connected",
		"config.status.degraded",
		"config.status.error",
		"config.status.unknown",
		"config.status.retry",
		"config.status.off_hint",
		"config.status.unconfigured_hint",
		"config.confirm_enable.title",
		"config.confirm_enable.delete",
		"config.confirm_enable.destroy",
		"config.confirm_enable.host",
		"config.confirm_enable.write",
	}

	valuesByLocale := make(map[string]map[string]string, len(locales))
	for _, locale := range locales {
		var values map[string]string
		if err := json.Unmarshal(mustReadUIFile(t, "lang/config/common/"+locale+".json"), &values); err != nil {
			t.Fatalf("parse %s common translations: %v", locale, err)
		}
		valuesByLocale[locale] = values
		for _, key := range keys {
			if strings.TrimSpace(values[key]) == "" {
				t.Errorf("%s is missing non-empty translation %q", locale, key)
			}
		}
	}

	for _, locale := range locales {
		if locale == "en" {
			continue
		}
		if valuesByLocale[locale]["config.precision.overview_desc"] == valuesByLocale["en"]["config.precision.overview_desc"] {
			t.Errorf("%s overview description must be translated, not copied from English", locale)
		}
	}
}

func TestConfigSaveDockAndRestartRespectDraftState(t *testing.T) {
	t.Parallel()

	html := normalizeAssetText(mustReadUIFile(t, "config.html"))
	for _, marker := range []string{`id="saveSection"`, `id="saveChangeCount"`, `id="saveValidation"`} {
		if !strings.Contains(html, marker) {
			t.Fatalf("config save dock missing %q", marker)
		}
	}

	mainJS := normalizeAssetText(mustReadUIFile(t, "js/config/main.js"))
	for _, marker := range []string{
		`window.AuraConfigState.dirtyPaths().length`,
		`config.precision.restart_save_first`,
		`restartBtn.setAttribute('aria-disabled'`,
		`if (hasUnsavedConfigChanges())`,
	} {
		if !strings.Contains(mainJS, marker) {
			t.Fatalf("config draft/restart contract missing %q", marker)
		}
	}
}

func TestConfigFormPrimitivesAndAdvancedDisclosure(t *testing.T) {
	t.Parallel()

	form := normalizeAssetText(mustReadUIFile(t, "cfg/form-builder.js"))
	for _, marker := range []string{
		`panel,`,
		`disclosure,`,
		`status,`,
		`emptyState,`,
		`modal,`,
		`actions,`,
		`pw-field`,
	} {
		if !strings.Contains(form, marker) {
			t.Fatalf("AuraConfigForm missing Precision primitive %q", marker)
		}
	}

	mainJS := normalizeAssetText(mustReadUIFile(t, "js/config/main.js"))
	for _, marker := range []string{
		`function enhanceConfigSectionLayout(`,
		`CONFIG_ADVANCED_KEY`,
		`className = 'pw-advanced'`,
		`config.precision.advanced_title`,
		`const configSectionObserver = new MutationObserver`,
		`enhanceConfigSectionLayout(activeSection)`,
	} {
		if !strings.Contains(mainJS, marker) {
			t.Fatalf("advanced disclosure integration missing %q", marker)
		}
	}
}

func TestConfigCatalogDrivesClientValidation(t *testing.T) {
	t.Parallel()

	catalog := normalizeAssetText(mustReadUIFile(t, "js/config/catalog.js"))
	for _, marker := range []string{`validationRules`, `'server.port'`, `min: 1`, `max: 65535`} {
		if !strings.Contains(catalog, marker) {
			t.Fatalf("config catalog validation rules missing %q", marker)
		}
	}

	mainJS := normalizeAssetText(mustReadUIFile(t, "js/config/main.js"))
	for _, marker := range []string{`function configValidationRules(`, `window.AuraConfigState.setRules(configValidationRules())`} {
		if !strings.Contains(mainJS, marker) {
			t.Fatalf("config validation wiring missing %q", marker)
		}
	}
}

func TestConfigPrecisionWorkspaceHasNoInlineStyles(t *testing.T) {
	t.Parallel()

	files := []string{"config.html", "js/config/main.js"}
	entries, err := os.ReadDir("cfg")
	if err != nil {
		t.Fatalf("read cfg directory: %v", err)
	}
	for _, entry := range entries {
		if !entry.IsDir() && strings.HasSuffix(entry.Name(), ".js") {
			files = append(files, "cfg/"+entry.Name())
		}
	}

	for _, file := range files {
		content := normalizeAssetText(mustReadUIFile(t, file))
		if strings.Contains(content, `style="`) || strings.Contains(content, `style='`) {
			t.Errorf("%s still contains inline style attributes", file)
		}
	}
}

func TestSecretsSharedStylesRemainAvailableInKnowledgeAndConfig(t *testing.T) {
	t.Parallel()

	for _, page := range []string{"config.html", "knowledge.html"} {
		content := normalizeAssetText(mustReadUIFile(t, page))
		if !strings.Contains(content, `/css/secrets-shared.css`) {
			t.Fatalf("%s must load the shared secrets presentation", page)
		}
	}
	css := normalizeAssetText(mustReadUIFile(t, "css/secrets-shared.css"))
	for _, marker := range []string{`.pw-page .secrets-empty`, `#panel-secrets .secrets-empty`, `.secrets-actions`} {
		if !strings.Contains(css, marker) {
			t.Fatalf("secrets-shared.css missing scoped marker %q", marker)
		}
	}
}
