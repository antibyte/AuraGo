package ui

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestConfigManusRequiresModalWhenDisablingReadOnly(t *testing.T) {
	t.Parallel()

	manusJS := readDesktopAssetText(t, "cfg/manus.js")
	for _, marker := range []string{
		"async function manusToggleReadOnly",
		"config.manus.read_only_disable_confirm_title",
		"config.manus.read_only_disable_confirm",
		"showConfirm(",
		"el.classList.contains('on')",
	} {
		if !strings.Contains(manusJS, marker) {
			t.Fatalf("Manus read-only modal contract missing %q", marker)
		}
	}
}

func TestConfigManusLoadsCachesAndDeduplicatesProjectSkills(t *testing.T) {
	t.Parallel()

	manusJS := readDesktopAssetText(t, "cfg/manus.js")
	for _, marker := range []string{
		"projectSkills: {}",
		"async function manusLoadProjectSkills",
		"project_id=' + encodeURIComponent(projectID)",
		"await manusLoadProjectSkills(cfg.allowed_project_ids",
		"if (kind === 'projects' && !wasSelected)",
		"new Map()",
	} {
		if !strings.Contains(manusJS, marker) {
			t.Fatalf("Manus project skill contract missing %q", marker)
		}
	}
}

func TestConfigManusDisablesRemoteActionsUntilStatusConfirmsEnabled(t *testing.T) {
	t.Parallel()

	manusJS := readDesktopAssetText(t, "cfg/manus.js")
	for _, marker := range []string{
		"actionsEnabled: false",
		"const actionsDisabled = ' disabled'",
		`id="manus-load-catalogs-btn"`,
		"function manusSetActionAvailability",
		"manusSetActionAvailability(data.status === 'ready')",
		"manusSetActionAvailability(false)",
		"button.disabled = !manusCatalogState.actionsEnabled",
		"loadButton.disabled = !manusCatalogState.actionsEnabled",
	} {
		if !strings.Contains(manusJS, marker) {
			t.Fatalf("Manus disabled-action contract missing %q", marker)
		}
	}
}

func TestConfigManusIsolatesCatalogFailuresAndRefreshesAfterSave(t *testing.T) {
	t.Parallel()

	manusJS := readDesktopAssetText(t, "cfg/manus.js")
	for _, marker := range []string{
		"Promise.allSettled(",
		"manusFetchCatalog(catalog.url)",
		"manusCatalogState.errors[catalog.kind]",
		"class=\"manus-catalog-error\"",
		"document.addEventListener('aurago:config-saved'",
		"void manusRefreshStatus()",
	} {
		if !strings.Contains(manusJS, marker) {
			t.Fatalf("Manus resilient catalog/status contract missing %q", marker)
		}
	}

	mainJS := readDesktopAssetText(t, "js/config/main.js")
	if !strings.Contains(mainJS, "document.dispatchEvent(new CustomEvent('aurago:config-saved'") {
		t.Fatal("global config save must notify the active integration section")
	}

	configCSS := readDesktopAssetText(t, "css/config.css")
	for _, marker := range []string{".manus-actions-row", ".manus-catalog-error"} {
		if !strings.Contains(configCSS, marker) {
			t.Fatalf("Manus layout feedback contract missing %q", marker)
		}
	}
}

func TestConfigManusFindingTranslationsAreComplete(t *testing.T) {
	t.Parallel()

	languages := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	for _, lang := range languages {
		var values map[string]string
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/config/manus/"+lang+".json")), &values); err != nil {
			t.Fatalf("parse Manus %s translations: %v", lang, err)
		}
		for _, key := range []string{
			"config.manus.read_only_disable_confirm_title",
			"config.manus.read_only_disable_confirm",
			"config.manus.status_ready",
			"help.manus.allowed_skills",
		} {
			if strings.TrimSpace(values[key]) == "" {
				t.Fatalf("Manus %s translation missing %q", lang, key)
			}
		}
	}
}

func TestConfigManusUnverifiedStatusYieldsToLatestProbeBrowser(t *testing.T) {
	page := feedbackPage(t, `
		<div id="manus-status-banner"></div>
		<button id="manus-test-btn" type="button" data-config-action-draft="true">Test Manus</button>
		<div id="manus-test-result"></div>`)
	if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "cfg/manus.js"))); err != nil {
		t.Fatalf("load Manus config: %v", err)
	}
	page.MustEval(`() => {
		window.I18N['config.manus.status_ready'] = 'API key stored; connection not verified';
		window.I18N['config.manus.status_loading'] = 'Checking Manus status';
		window.I18N['config.manus.testing'] = 'Testing Manus';
		window.I18N['config.manus.test_failed'] = 'Manus test failed';
		window.I18N['config.manus.test_ok'] = 'Manus API reachable';
		window.configData = { manus: { enabled: true, configured: true, api_key: '••••••••' } };
		AuraConfigState.init(configData);
		AuraConfigState.bind(document);
		window.__delayManusStatus = false;
		window.__releaseManusStatus = null;
		window.fetch = async (url) => {
			if (url === '/api/manus/status') {
				const answer = () => new Response(JSON.stringify({ status: 'ready', configured: true }), { status: 200 });
				if (window.__delayManusStatus) return new Promise(resolve => { window.__releaseManusStatus = () => resolve(answer()); });
				return answer();
			}
			if (url === '/api/manus/test') return new Response(JSON.stringify({ status: 'error', message: 'Invalid API key' }), { status: 401 });
			return new Response('{}', { status: 404 });
		};
	}`)
	page.MustEval(`async () => { await manusRefreshStatus(); }`)
	if !page.MustEval(`()=>document.getElementById('manus-status-banner').dataset.state==='degraded'&&document.getElementById('manus-status-banner').textContent.includes('API key stored; connection not verified')&&manusCatalogState.actionsEnabled`).Bool() {
		t.Fatal("a stored key without an API probe must not appear as a connected Manus service")
	}
	page.MustEval(`()=>{window.__delayManusStatus=true;window.__pendingManusStatus=manusRefreshStatus()}`)
	waitForJSBool(t, page, `()=>typeof window.__releaseManusStatus==='function'`)
	page.MustEval(`async()=>{await manusTestConnection()}`)
	if !page.MustEval(`()=>document.getElementById('manus-status-banner').dataset.state==='error'&&document.getElementById('manus-status-banner').textContent.includes('Invalid API key')&&document.getElementById('manus-test-result').dataset.state==='error'`).Bool() {
		t.Fatal("a rejected Manus probe must replace the configured status with its current failure")
	}
	page.MustEval(`()=>window.__releaseManusStatus()`)
	page.MustEval(`async()=>{await window.__pendingManusStatus}`)
	if !page.MustEval(`()=>document.getElementById('manus-status-banner').dataset.state==='error'&&document.getElementById('manus-status-banner').textContent.includes('Invalid API key')`).Bool() {
		t.Fatal("a late configured response must not overwrite the latest rejected Manus probe")
	}
}
