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
	}`)
	evalFailures(t, page, `() => {
		const failures = [];
		for (const [service, render, id] of [
			['Dograh', dograhRenderStatus, 'dograh-status-box'],
			['Manifest', manifestRenderStatus, 'manifest-status-panel']
		]) {
			const raw = 'synthetic ' + service + ' setup diagnostic';
			const banner = document.getElementById(id);
			for (const flags of [{}, { setup_required: true }, { admin_setup_required: true }]) {
				render({ status: 'setup_required', message: raw, ...flags });
				const expected = 'Localized ' + service + (flags.admin_setup_required ? ' admin' : ' setup') + ' hint';
				if (banner.dataset.state !== 'degraded' || !banner.innerText.includes(expected) || banner.innerText.includes(raw)) {
					failures.push(service + ' must show the localized setup hint without the raw diagnostic');
				}
			}
		}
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

func TestSidecarProbeSetupFeedbackBrowser(t *testing.T) {
	page := feedbackPage(t, `
        <select data-path="manifest.mode"><option value="managed" selected>Managed</option></select>
        <select data-path="dograh.mode"><option value="managed" selected>Managed</option></select>
        <button id="manifest-test-btn">Check</button><div id="manifest-result"></div><div id="manifest-status-panel"></div>
        <button id="dograh-test-btn">Check</button><div id="dograh-test-result"></div><div id="dograh-status-box"></div>`)
	for _, path := range []string{"cfg/manifest.js", "cfg/dograh.js"} {
		if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, path))); err != nil {
			t.Fatal(err)
		}
	}
	page.MustEval(`async () => {
        Object.assign(window.I18N, {
            'config.manifest.admin_setup_required': 'Create a Manifest admin',
            'config.dograh.admin_setup_required': 'Save a Dograh key',
            'config.status.service_running': 'Service is running',
            'config.status.service_stopped': 'Service has stopped'
        });
        window.configData = { manifest: {enabled:true,mode:'managed'}, dograh: {enabled:true,mode:'managed'} };
        AuraConfigState.init(configData);
        window.fetch = async url => new Response(JSON.stringify(url === '/api/dograh/test'
            ? { status: 'setup_required', message: 'raw key diagnostic' }
            : { status: 'running', admin_setup_required: true }), {status:200});
        await manifestTestConnection();
        await dograhAction('test');
    }`)
	for _, tc := range []struct{ banner, result, want string }{
		{"manifest-status-panel", "manifest-result", "Create a Manifest admin"},
		{"dograh-status-box", "dograh-test-result", "Save a Dograh key"},
	} {
		if !page.MustEval(`(banner,result,want)=>{
            const b=document.getElementById(banner), r=document.getElementById(result);
            return b.dataset.state==='degraded' && r.dataset.state==='warning' &&
                [b,r].every(e=>e.textContent.includes(want)&&!/raw key diagnostic|setup_required|^running$/.test(e.textContent.trim()));
        }`, tc.banner, tc.result, tc.want).Bool() {
			t.Errorf("%s must show the localized setup step next to the button and in the banner: %s", tc.banner, page.MustEval(`ids=>JSON.stringify(ids.map(id=>{const e=document.getElementById(id);return [e.dataset.state, e.textContent]}))`, []string{tc.banner, tc.result}).String())
		}
	}
	if !page.MustEval(`()=>manifestStatusSpec({status:'stopped'}).detail.includes('Service has stopped')`).Bool() {
		t.Error("stopped services need a translated status")
	}
}
