package ui

import (
	"encoding/json"
	"fmt"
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
		for _, key := range []string{"config.devices.protocol_rdp", "config.devices.protocol_change_confirm", "config.devices.protocol_saved_empty"} {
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
		const row = {id:'rdp-fixture', name:'Fixture host', type:'hypervisor-lab', protocol:'rdp', ip_address:'192.0.2.10', port:0, username:'legacy-user', description:'old description', mac_address:'02:00:00:00:00:10', tags:['keep-tag'], credential_id:'', vault_secret_id:'vault-id-fixture'};
		const blankProtocol = {id:'legacy-fixture', name:'Legacy host', type:'old-device', protocol:'', ip_address:'192.0.2.11', port:0, username:'legacy-user-2', description:'legacy description', mac_address:'02:00:00:00:00:11', tags:['legacy-tag'], credential_id:'', vault_secret_id:'legacy-vault-id'};
		window.__deviceRows = [row, blankProtocol];
		window.__deviceWrites = [];
		window.fetch = async (input, init = {}) => {
			const url = new URL(String((input && input.url) || input), location.href);
			const method = String(init.method || 'GET').toUpperCase();
			const json = body => new Response(JSON.stringify(body), {status:200, headers:{'Content-Type':'application/json'}});
			if (url.pathname === '/api/devices' && method === 'GET') return json(window.__deviceRows);
			if (url.pathname === '/api/credentials' && method === 'GET') return json([]);
			if (url.pathname.startsWith('/api/devices/') && method === 'PUT') {
				window.__deviceWrites.push(JSON.parse(init.body || '{}'));
				return json({status:'ok'});
			}
			return nativeFetch(input, init);
		};
	}`)
	page.MustEval(`async () => { await selectSection('devices', {scrollBehavior:'auto'}); resetDirtySnapshot(); }`)
	waitForJSBool(t, page, `() => !!document.querySelector('[data-device-edit="rdp-fixture"]')`)
	for _, width := range []int{390, 768, 1440} {
		page.MustSetViewport(width, 844, 1, width == 390)
		waitForJSBool(t, page, `() => window.innerWidth === `+fmt.Sprint(width))
		if !page.MustEval(`() => {
			const table = document.querySelector('.devices-table');
			const row = table.tBodies[0].rows[0];
			row.scrollIntoView({block:'center', behavior:'instant'});
			const mobile = innerWidth <= 768;
			const buttons = Array.from(row.querySelectorAll('button'));
			return row.cells[3].textContent === '0' && table.parentNode.scrollWidth <= table.parentNode.clientWidth + 1 &&
				(!mobile || (getComputedStyle(row).display === 'grid' && row.cells[2].clientWidth >= 100 &&
					row.cells[2].dataset.label === table.tHead.rows[0].cells[2].textContent)) &&
				Array.from(row.cells).every(cell => cell.scrollWidth <= cell.clientWidth + 1) &&
				buttons.length === 2 && buttons.every(button => {
					const r = button.getBoundingClientRect();
					return (!mobile || (r.width >= 44 && r.height >= 44)) &&
						button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
				});
		}`).Bool() {
			t.Fatalf("device values or actions unavailable at %d pixels", width)
		}
	}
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
	if !page.MustEval(`() => {
		const payload = window.__deviceWrites[0];
		return payload.type === 'hypervisor-lab' && payload.protocol === 'rdp' && payload.ip_address === '192.0.2.10' && payload.port === 0 &&
			payload.username === 'legacy-user' && payload.mac_address === '02:00:00:00:00:10' && payload.tags[0] === 'keep-tag' &&
			payload.vault_secret_id === 'vault-id-fixture' && payload.description === 'checked' && !Object.hasOwn(payload, 'file_access');
	}`).Bool() {
		t.Fatal("editing another field did not preserve the unrelated device fields and zero port")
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
	page.MustEval(`async () => {
		await devicesShowModal('legacy-fixture');
		if (document.getElementById('device-field-protocol').value !== '') throw new Error('blank protocol was not selected');
		document.getElementById('device-field-desc').value='legacy updated';
		await devicesSave();
	}`)
	waitForJSBool(t, page, `() => window.__deviceWrites.length === 3`)
	if !page.MustEval(`() => {
		const payload = window.__deviceWrites[2];
		return payload.type === 'old-device' && payload.protocol === '' && payload.ip_address === '192.0.2.11' && payload.port === 0 &&
			payload.username === 'legacy-user-2' && payload.mac_address === '02:00:00:00:00:11' && payload.tags[0] === 'legacy-tag' &&
			payload.vault_secret_id === 'legacy-vault-id' && payload.description === 'legacy updated';
	}`).Bool() {
		t.Fatal("editing a legacy device did not preserve its blank protocol and unrelated fields")
	}
}
