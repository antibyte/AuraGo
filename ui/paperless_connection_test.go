package ui

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestPaperlessErrorLocaleKeys(t *testing.T) {
	locales := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	keys := []string{
		"config.paperless.test_error_cancelled",
		"config.paperless.test_error_http",
		"config.paperless.test_error_invalid",
		"config.paperless.test_error_timeout",
		"config.paperless.test_error_unreachable",
	}
	for _, locale := range locales {
		t.Run(locale, func(t *testing.T) {
			data, err := Content.ReadFile("lang/config/sections/" + locale + ".json")
			if err != nil {
				t.Fatal(err)
			}
			var words map[string]string
			if err := json.Unmarshal(data, &words); err != nil {
				t.Fatal(err)
			}
			for _, key := range keys {
				if strings.TrimSpace(words[key]) == "" {
					t.Errorf("missing translation for %s", key)
				}
			}
			if !strings.Contains(words["config.paperless.test_error_http"], "{{status}}") {
				t.Error("HTTP error translation must include {{status}}")
			}
		})
	}
}

func TestPaperlessConnectionErrorFeedbackBrowser(t *testing.T) {
	page := feedbackPage(t, `<button id="paperless-test-btn" type="button">Test connection</button><span id="paperless-test-status"></span>`)
	if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "cfg/paperless.js"))); err != nil {
		t.Fatalf("load paperless config module: %v", err)
	}
	evalFailures(t, page, `async () => {
		const failures = [];
		const expect = (name, actual, wanted) => {
			if (JSON.stringify(actual) !== JSON.stringify(wanted)) failures.push(name + ': got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(wanted));
		};
		window.I18N['config.paperless.test_failed'] = 'Verbindung fehlgeschlagen';
		window.I18N['config.paperless.test_error_http'] = 'Paperless-ngx antwortet mit HTTP-Status {status}.';
		window.I18N['config.paperless.test_error_invalid'] = 'Paperless-ngx hat eine ungültige API-Antwort geliefert.';
		window.I18N['config.paperless.test_error_timeout'] = 'Zeitüberschreitung bei der Anfrage an Paperless-ngx.';
		window.I18N['config.paperless.test_error_cancelled'] = 'Der Verbindungstest mit Paperless-ngx wurde abgebrochen.';
		window.I18N['config.paperless.test_error_unreachable'] = 'Paperless-ngx ist nicht erreichbar.';
		window.AuraConfigState.init({paperless_ngx:{enabled:true,url:'https://paperless.fixture.invalid',api_token:'synthetic-paperless-token'}});
		let response = {status:'error',message:'Paperless-ngx replied with HTTP 500',data:{code:'paperless_http_error',http_status:500}};
		window.fetch = async (url, options) => {
			if (url !== '/api/paperless/test' || options.method !== 'POST') throw new Error('unexpected fixture request');
			return new Response(JSON.stringify(response), {status:200,headers:{'Content-Type':'application/json'}});
		};
		const http = await window.paperlessTestConnection();
		const line = document.getElementById('paperless-test-status');
		expect('HTTP failure is localized with service and status', [http.state,line.textContent], ['error','Verbindung fehlgeschlagen Paperless-ngx antwortet mit HTTP-Status 500.']);
		response = {status:'error',message:'Paperless-ngx returned an invalid API response',data:{code:'paperless_invalid_response'}};
		const invalid = await window.paperlessTestConnection();
		expect('invalid response is classified without upstream detail', [invalid.state,line.textContent], ['error','Verbindung fehlgeschlagen Paperless-ngx hat eine ungültige API-Antwort geliefert.']);
		return JSON.stringify(failures);
	}`)
}
