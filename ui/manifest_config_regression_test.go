package ui

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestManifestConfigModuleIsRegistered(t *testing.T) {
	mainJS, err := os.ReadFile(filepath.Join("js", "config", "main.js"))
	if err != nil {
		t.Fatalf("read config main.js: %v", err)
	}
	text := string(mainJS)
	for _, marker := range []string{
		"{ key: 'manifest'",
		"manifest: { m: 'manifest', fn: 'renderManifestSection' }",
	} {
		if !strings.Contains(text, marker) {
			t.Fatalf("config main.js missing Manifest marker %q", marker)
		}
	}
}

func TestManifestConfigModuleControls(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("cfg", "manifest.js"))
	if err != nil {
		t.Fatalf("read cfg/manifest.js: %v", err)
	}
	text := string(raw)
	if strings.Contains(text, "alert(") {
		t.Fatal("cfg/manifest.js must not use alert()")
	}
	for _, marker := range []string{
		"renderManifestSection",
		"manifestTestConnection",
		"manifestStartSidecars",
		"manifestStopSidecars",
		"manifest.api_key",
		"manifest.postgres_password",
		"manifest.better_auth_secret",
		"if (managed) {",
		"manifestSelectField('config.manifest.url_label'",
		"manifestSelectField('config.manifest.host_label'",
		"manifestSelectField('config.manifest.image_label'",
		"manifestSelectField('config.manifest.postgres_image_label'",
		"manifestSelectField('config.manifest.health_path_label'",
		"manifestSelectField('config.manifest.external_base_url_label'",
		"config.manifest.routing_title",
		"manifest.routing.enabled",
		"manifest.routing.specificity_mode",
		"manifest.routing.specificity",
		"manifest.routing.headers",
		"manifestRoutingHeaderRows",
		"manifestRoutingAddHeader",
		"manifestRoutingRemoveHeader",
		"manifestPayload",
		"return { draft: cfgDraftPatch(['manifest']) }",
		"/api/manifest/test",
		"/api/manifest/start",
		"/api/manifest/stop",
	} {
		if !strings.Contains(text, marker) {
			t.Fatalf("cfg/manifest.js missing marker %q", marker)
		}
	}
	for _, forbidden := range []string{
		"manifestField('config.manifest.url_label', 'help.manifest.url',\n            '<input",
		"manifestField('config.manifest.host_label', 'help.manifest.host',\n            '<input",
		"manifestField('config.manifest.image_label', 'help.manifest.image',\n            '<input",
		"manifestField('config.manifest.postgres_image_label', 'help.manifest.postgres_image',\n            '<input",
		"manifestField('config.manifest.health_path_label', 'help.manifest.health_path',\n            '<input",
		"manifestField('config.manifest.external_base_url_label', 'help.manifest.external_base_url',\n            '<input",
	} {
		if strings.Contains(text, forbidden) {
			t.Fatalf("cfg/manifest.js still renders constrained Manifest field as text input: %q", forbidden)
		}
	}
}

func TestSidecarSetupStatusSuppressesRawMessagesBrowser(t *testing.T) {
	assertLangKeys(t, filepath.Join("lang", "config", "sections"), []string{"config.manifest.setup_required"})
	page := feedbackPage(t, `<div id="dograh-status-box"></div><div id="manifest-status-panel"></div>`)
	if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "cfg/dograh.js"))); err != nil {
		t.Fatalf("load Dograh config: %v", err)
	}
	if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "cfg/manifest.js"))); err != nil {
		t.Fatalf("load Manifest config: %v", err)
	}
	page.MustEval(`() => {
		window.I18N['config.dograh.setup_required'] = 'Localized Dograh setup hint';
		window.I18N['config.dograh.admin_setup_required'] = 'Localized Dograh admin hint';
		window.I18N['config.manifest.setup_required'] = 'Localized Manifest setup hint';
		window.I18N['config.manifest.admin_setup_required'] = 'Localized Manifest admin hint';
		window.__statusBanners = {};
		window.cfgStatusBanner = (id, state, spec) => { window.__statusBanners[id] = { state, detail: spec.detail }; };
	}`)
	evalFailures(t, page, `() => {
		const failures = [];
		const rawDograh = 'synthetic Dograh setup diagnostic';
		const rawManifest = 'synthetic Manifest setup diagnostic';
		dograhRenderStatus({ status: 'setup_required', setup_required: true, message: rawDograh });
		const dograh = window.__statusBanners['dograh-status-box'];
		if (dograh.state !== 'degraded' || !dograh.detail.includes('Localized Dograh setup hint') || dograh.detail.includes(rawDograh)) failures.push('Dograh setup status must keep its localized hint and suppress raw message');
		dograhRenderStatus({ status: 'setup_required', setup_required: true, admin_setup_required: true, message: rawDograh });
		if (!window.__statusBanners['dograh-status-box'].detail.includes('Localized Dograh admin hint') || window.__statusBanners['dograh-status-box'].detail.includes(rawDograh)) failures.push('Dograh admin setup status must keep its specific localized hint');
		const manifest = manifestStatusSpec({ status: 'setup_required', message: rawManifest });
		if (manifest.state !== 'degraded' || !manifest.detail.includes('Localized Manifest setup hint') || manifest.detail.includes(rawManifest)) failures.push('Manifest setup status must keep its localized hint and suppress raw message');
		const manifestAdmin = manifestStatusSpec({ status: 'setup_required', admin_setup_required: true, message: rawManifest });
		if (!manifestAdmin.detail.includes('Localized Manifest admin hint') || manifestAdmin.detail.includes(rawManifest)) failures.push('Manifest admin setup status must keep its specific localized hint');
		const ordinary = manifestStatusSpec({ status: 'running', message: 'ordinary status detail' });
		if (!ordinary.detail.includes('ordinary status detail')) failures.push('ordinary status detail must remain visible');
		return JSON.stringify(failures);
	}`)
}

func TestManifestProbeDraftPreservesSavedTargetAndRejectsAutofillBrowser(t *testing.T) {
	page := feedbackPage(t, `
		<input id="manifest-url" data-path="manifest.url" value="http://manifest:2099">
		<input id="manifest-key" type="password" data-path="manifest.api_key" value="">
		<input type="hidden" data-path="manifest.routing.headers" data-type="json" data-manifest-routing-headers-store value="{}">`)
	if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "cfg/manifest.js"))); err != nil {
		t.Fatalf("load manifest config: %v", err)
	}
	page.MustEval(`() => {
		window.configData = { manifest: {
			enabled: true, mode: 'managed', url: 'http://manifest:2099', external_base_url: 'https://app.manifest.build/v1',
			api_key: '••••••••', routing: { enabled: false, specificity_mode: 'off', specificity: '', headers: {} }
		} };
		AuraConfigState.init(configData);
		AuraConfigState.bind(document);
	}`)
	evalFailures(t, page, `() => {
		const payload = manifestPayload();
		const failures = [];
		const expected = { draft: { manifest: { url: 'http://manifest:2099', routing: { headers: {} } } } };
		if (JSON.stringify(payload) !== JSON.stringify(expected)) failures.push('clean probe changed the saved target or sent extra fields: ' + JSON.stringify(payload));
		document.getElementById('manifest-key').value = 'synthetic-autofill-value';
		const autofillPayload = manifestPayload();
		if (JSON.stringify(autofillPayload) !== JSON.stringify(expected)) failures.push('autofill entered the probe payload or changed the target');
		return JSON.stringify(failures);
	}`)
	page.MustElement("#manifest-url").MustSelectAllText().MustInput("http://changed.example:2099")
	if got := page.MustEval(`() => JSON.stringify(manifestPayload())`).String(); got != `{"draft":{"manifest":{"url":"http://changed.example:2099","routing":{"headers":{}}}}}` {
		t.Fatalf("intentional target draft = %s", got)
	}
}
