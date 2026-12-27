package ui

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestConfigDevicesTranslationsCoverAllLocales(t *testing.T) {
	locales := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	for _, locale := range locales {
		path := "lang/config/devices/" + locale + ".json"
		var values map[string]string
		if err := json.Unmarshal(mustReadUIFile(t, path), &values); err != nil {
			t.Fatalf("parse %s: %v", path, err)
		}
		for _, key := range []string{"config.devices.protocol_rdp", "config.devices.protocol_change_confirm"} {
			if strings.TrimSpace(values[key]) == "" {
				t.Errorf("%s is missing %q", path, key)
			}
		}
	}
}

func TestConfigDevicesProtectStoredChoicesBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOrigin(t, "en", false) + "/config#overview")
	page = page.Timeout(30 * time.Second)
	defer page.MustClose()
	page.MustWaitLoad()
	waitForJSBool(t, page, `() => !!document.querySelector('.pw-overview-card')`)
	page.MustEval(`() => {
		const nativeFetch = window.fetch.bind(window);
		const row = {id:'rdp-fixture', name:'Fixture host', type:'hypervisor-lab', protocol:'rdp', ip_address:'192.0.2.10', port:0, username:'', description:'', mac_address:'', tags:[], credential_id:'', vault_secret_id:''};
		window.__deviceRows = [row];
		window.__deviceWrites = [];
		window.fetch = async (input, init = {}) => {
			const url = new URL(String((input && input.url) || input), location.href);
			const method = String(init.method || 'GET').toUpperCase();
			const json = body => new Response(JSON.stringify(body), {status:200, headers:{'Content-Type':'application/json'}});
			if (url.pathname === '/api/devices' && method === 'GET') return json(window.__deviceRows);
			if (url.pathname === '/api/credentials' && method === 'GET') return json([]);
			if (url.pathname === '/api/devices/rdp-fixture' && method === 'PUT') {
				window.__deviceWrites.push(JSON.parse(init.body || '{}'));
				return json({status:'ok'});
			}
			return nativeFetch(input, init);
		};
	}`)
	page.MustEval(`async () => { await selectSection('devices', {scrollBehavior:'auto'}); resetDirtySnapshot(); }`)
	waitForJSBool(t, page, `() => !!document.querySelector('[data-device-edit="rdp-fixture"]')`)
	page.MustEval(`async () => { await devicesShowModal('rdp-fixture'); }`)
	if !page.MustEval(`() => {
		const type = document.getElementById('device-field-type');
		const protocol = document.getElementById('device-field-protocol');
		return type.value === 'hypervisor-lab' && [...type.options].some(option => option.value === 'hypervisor-lab' && option.textContent === 'hypervisor-lab') &&
			protocol.value === 'rdp' && [...protocol.options].some(option => option.value === 'rdp') && document.getElementById('device-field-port').value === '0';
	}`).Bool() {
		t.Fatal("saved unknown type or RDP protocol was not visibly selected")
	}
	page.MustEval(`() => { document.getElementById('device-field-port').value = ''; }`)
	page.MustEval(`async () => { document.getElementById('device-field-desc').value='checked'; await devicesSave(); }`)
	waitForJSBool(t, page, `() => window.__deviceWrites.length === 1`)
	if !page.MustEval(`() => window.__deviceWrites[0].type === 'hypervisor-lab' && window.__deviceWrites[0].protocol === 'rdp' && window.__deviceWrites[0].ip_address === '192.0.2.10' && window.__deviceWrites[0].port === 0 && window.__deviceWrites[0].description === 'checked'`).Bool() {
		t.Fatal("editing another field did not submit the stored type, RDP protocol, address, and zero port")
	}

	page.MustEval(`async () => {
		await devicesShowModal('rdp-fixture');
		document.getElementById('device-field-protocol').value = 'ssh';
		window.__deviceConfirmMessages = [];
		window.showConfirmDialog = async options => { window.__deviceConfirmMessages.push(options.message); return {confirmed:false}; };
		await devicesSave();
	}`)
	if !page.MustEval(`() => window.__deviceWrites.length === 1 && window.__deviceConfirmMessages[0] === t('config.devices.protocol_change_confirm') && !!document.getElementById('device-dialog')`).Bool() {
		t.Fatal("cancelling the RDP switch should explain the file-access consequence and leave the edit open")
	}
	page.MustEval(`async () => {
		window.showConfirmDialog = async options => { window.__deviceConfirmMessages.push(options.message); return {confirmed:true}; };
		await devicesSave();
	}`)
	waitForJSBool(t, page, `() => window.__deviceWrites.length === 2`)
	if !page.MustEval(`() => window.__deviceWrites[1].protocol === 'ssh' && window.__deviceWrites[1].type === 'hypervisor-lab'`).Bool() {
		t.Fatal("confirmed protocol switch did not preserve the saved device type")
	}
}
