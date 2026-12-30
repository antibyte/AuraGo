package ui

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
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
			"config.manus.status_draft_changed",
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
		window.I18N['config.manus.test_rejected'] = 'Check the saved Manus key';
		window.__delayManusStatus = false;
		window.__releaseManusStatus = null;
		window.fetch = async (url) => {
			if (url === '/api/manus/status') {
				const answer = () => new Response(JSON.stringify({ status: 'ready', configured: true }), { status: 200 });
				if (window.__delayManusStatus) return new Promise(resolve => { window.__releaseManusStatus = () => resolve(answer()); });
				return answer();
			}
			if (url === '/api/manus/test') return new Response(JSON.stringify({ status: 'error', message: 'raw upstream message', code: 'unauthenticated', upstream_status: 401 }), { status: 502 });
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
	if !page.MustEval(`()=>document.getElementById('manus-status-banner').dataset.state==='error'&&['manus-status-banner','manus-test-result'].every(id=>{const s=document.getElementById(id).textContent;return s.includes('Check the saved Manus key')&&!s.includes('raw upstream message')})&&document.getElementById('manus-test-result').dataset.state==='error'`).Bool() {
		t.Fatal("a rejected Manus probe must replace the configured status with its current failure")
	}
	page.MustEval(`()=>window.__releaseManusStatus()`)
	page.MustEval(`async()=>{await window.__pendingManusStatus}`)
	if !page.MustEval(`()=>document.getElementById('manus-status-banner').dataset.state==='error'&&document.getElementById('manus-status-banner').textContent.includes('Check the saved Manus key')`).Bool() {
		t.Fatal("a late configured response must not overwrite the latest rejected Manus probe")
	}
}

func TestConfigManusStaleProbeIsDiscardedOnRerenderAndDraftChangeBrowser(t *testing.T) {
	page := feedbackPage(t, "")
	if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "cfg/manus.js"))); err != nil {
		t.Fatalf("load Manus config: %v", err)
	}
	page.MustEval(`() => {
		window.I18N['config.manus.status_ready'] = 'API key stored; connection not verified';
		window.I18N['config.manus.status_loading'] = 'Checking Manus status';
		window.I18N['config.manus.status_draft_changed'] = 'Unsaved changes; connection not verified';
		window.I18N['config.manus.testing'] = 'Testing Manus';
		window.I18N['config.manus.test_failed'] = 'Manus test failed';
		window.I18N['config.manus.test_ok'] = 'Manus API reachable';
		window.I18N['config.manus.catalog_not_loaded'] = 'Catalog not loaded';
		window.escapeAttr = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
		window.EYE_OPEN_SVG = '<svg></svg>';
		window.cfgIcon = () => '';
		window.attachChangeListeners = () => {};
		window.configData = { manus: { enabled: true, configured: true, api_key: '••••••••', allowed_project_ids: [], allowed_connector_ids: [], allowed_skill_ids: [] } };
		AuraConfigState.init(configData);
		AuraConfigState.bind(document);
		AuraConfigState.beginSection('manus');
		window.__pendingManusTests = [];
		window.fetch = async (url, options = {}) => {
			if (url === '/api/manus/status') return new Response(JSON.stringify({ status: 'ready', configured: true }), { status: 200 });
			if (url === '/api/manus/test') return new Promise((resolve, reject) => {
				window.__pendingManusTests.push(resolve);
				if (options.signal) options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
			});
			if (String(url).startsWith('/api/manus/')) return new Response(JSON.stringify({ items: [] }), { status: 200 });
			return new Response('{}', { status: 404 });
		};
	}`)
	page.MustEval(`async () => { await renderManusSection({ label: 'Manus', desc: 'Synthetic fixture' }); }`)
	page.MustEval(`() => {
		const key = document.querySelector('[data-path="manus.api_key"]');
		key.value = 'autofill-like-test-value';
		key.dispatchEvent(new Event('input', { bubbles: true }));
		key.value = '';
	}`)
	if !page.MustEval(`() => JSON.stringify(cfgDraftPatch(['manus'])).indexOf('autofill-like-test-value') < 0 && document.getElementById('manus-status-banner').dataset.state !== 'unknown'`).Bool() {
		t.Fatal("an untrusted autofill-like value must not invalidate Manus status or enter its draft")
	}
	page.MustEval(`() => { window.__firstManusProbe = manusTestConnection(); }`)
	waitForJSBool(t, page, `() => window.__pendingManusTests.length === 1`)
	page.MustEval(`async () => { await renderManusSection({ label: 'Manus', desc: 'Synthetic fixture reopened' }); }`)
	page.MustEval(`() => window.__pendingManusTests[0](new Response(JSON.stringify({ status: 'success' }), { status: 200 }))`)
	page.MustEval(`async () => { await window.__firstManusProbe; }`)
	if !page.MustEval(`() => document.getElementById('manus-status-banner').dataset.state !== 'connected' && !document.getElementById('manus-test-result').textContent.trim()`).Bool() {
		t.Fatal("a test started before reopening Manus must not update the new section")
	}

	page.MustEval(`() => { window.__secondManusProbe = manusTestConnection(); }`)
	waitForJSBool(t, page, `() => window.__pendingManusTests.length === 2`)
	page.MustElement(`[data-path="manus.api_key"]`).MustClick()
	page.Keyboard.MustType(input.KeyS, input.KeyY, input.KeyN, input.KeyT, input.KeyH, input.KeyE, input.KeyT, input.KeyI, input.KeyC)
	waitForJSBool(t, page, `() => document.getElementById('manus-status-banner').dataset.state === 'unknown'`)
	if page.MustEval(`() => JSON.stringify(manusCatalogState).includes('synthetic')`).Bool() {
		t.Fatal("the Manus probe guard must keep only draft revisions, not copied key values")
	}
	page.MustEval(`async () => { await window.__secondManusProbe; }`)
	if !page.MustEval(`() => document.getElementById('manus-status-banner').dataset.state === 'unknown' && document.getElementById('manus-status-banner').textContent.includes('Unsaved changes; connection not verified') && !document.getElementById('manus-test-result').textContent.trim()`).Bool() {
		t.Fatal("a test for an older Manus draft must not report success after the key changes")
	}
}

func TestConfigManusLateCatalogDoesNotRestoreStaleProbeResultBrowser(t *testing.T) {
	page := feedbackPage(t, "")
	if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "cfg/manus.js"))); err != nil {
		t.Fatalf("load Manus config: %v", err)
	}
	page.MustEval(`() => {
		window.I18N['config.manus.status_ready'] = 'API key stored; connection not verified';
		window.I18N['config.manus.status_loading'] = 'Checking Manus status';
		window.I18N['config.manus.status_draft_changed'] = 'Unsaved changes; connection not verified';
		window.I18N['config.manus.testing'] = 'Testing Manus';
		window.I18N['config.manus.test_failed'] = 'Manus test failed';
		window.I18N['config.manus.test_ok'] = 'Manus API reachable';
		window.I18N['config.manus.catalog_not_loaded'] = 'Catalog not loaded';
		window.I18N['config.manus.catalog_load_failed'] = 'Catalog failed';
		window.I18N['config.common.loading'] = 'Loading';
		window.I18N['config.feedback.done'] = 'Done';
		window.escapeAttr = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
		window.EYE_OPEN_SVG = '<svg></svg>';
		window.cfgIcon = () => '';
		window.attachChangeListeners = () => {};
		window.toggleBool = el => {
			const on = el.classList.toggle('on');
			AuraConfigState.set(el.dataset.path, on);
		};
		window.configData = { manus: { enabled: true, configured: true, api_key: '••••••••', read_only: false, allowed_project_ids: [], allowed_connector_ids: [], allowed_skill_ids: [] } };
		AuraConfigState.init(configData);
		AuraConfigState.bind(document);
		AuraConfigState.beginSection('manus');
		window.__pendingManusCatalogs = [];
		window.__releaseManusCatalogs = () => {
			const pending = window.__pendingManusCatalogs.splice(0);
			pending.forEach(resolve => resolve(new Response(JSON.stringify({ items: [] }), { status: 200 })));
		};
		window.fetch = async (url) => {
			if (url === '/api/manus/status') return new Response(JSON.stringify({ status: 'ready', configured: true }), { status: 200 });
			if (url === '/api/manus/test') return new Response(JSON.stringify({ status: 'success' }), { status: 200 });
			if (['/api/manus/projects', '/api/manus/connectors', '/api/manus/skills'].includes(url)) {
				return new Promise(resolve => window.__pendingManusCatalogs.push(resolve));
			}
			return new Response('{}', { status: 404 });
		};
	}`)
	page.MustEval(`async () => { await renderManusSection({ label: 'Manus', desc: 'Synthetic fixture' }); }`)
	page.MustEval(`() => { window.__reopenedProbe = manusTestConnection(); }`)
	waitForJSBool(t, page, `() => window.__pendingManusCatalogs.length === 3`)
	page.MustEval(`async () => { await renderManusSection({ label: 'Manus', desc: 'Synthetic fixture reopened' }); }`)
	page.MustEval(`() => window.__releaseManusCatalogs()`)
	page.MustEval(`async () => { await window.__reopenedProbe; }`)
	if !page.MustEval(`() => document.getElementById('manus-status-banner').dataset.state !== 'connected' && !document.getElementById('manus-test-result').textContent.trim()`).Bool() {
		t.Fatal("a successful test whose catalog finished after reopening must not report into the new Manus section")
	}

	page.MustEval(`() => { window.__toggledProbe = manusTestConnection(); }`)
	waitForJSBool(t, page, `() => window.__pendingManusCatalogs.length === 3`)
	page.MustEval(`() => document.querySelector('[data-path="manus.read_only"]').click()`)
	waitForJSBool(t, page, `() => document.getElementById('manus-status-banner').dataset.state === 'unknown'`)
	page.MustEval(`() => window.__releaseManusCatalogs()`)
	page.MustEval(`async () => { await window.__toggledProbe; }`)
	if !page.MustEval(`() => document.getElementById('manus-status-banner').dataset.state === 'unknown' && document.getElementById('manus-status-banner').textContent.includes('Unsaved changes; connection not verified') && !document.getElementById('manus-test-result').textContent.trim()`).Bool() {
		t.Fatal("a late catalog response must not restore a success result after the read-only draft changed")
	}
}
