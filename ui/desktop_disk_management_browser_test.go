package ui

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

func TestDesktopDiskManagementTranslations(t *testing.T) {
	locales := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	load := func(name string) map[string]string {
		t.Helper()
		data, err := fs.ReadFile(Content, name)
		if err != nil {
			t.Fatal(err)
		}
		var messages map[string]string
		if err = json.Unmarshal(data, &messages); err != nil {
			t.Fatal(err)
		}
		for key := range messages {
			if (strings.Contains(key, "disk_management") || strings.HasPrefix(key, "config.virtual_desktop.disk_")) &&
				strings.Count(string(data), `"`+key+`":`) != 1 {
				t.Errorf("%s: duplicate disk management key %s", name, key)
			}
		}
		return messages
	}
	base := load("lang/disk_management/en.json")
	baseConfig := load("lang/config/virtual_desktop/en.json")
	for _, locale := range locales {
		app := load("lang/disk_management/" + locale + ".json")
		for key := range base {
			if app[key] == "" {
				t.Errorf("%s: missing %s", locale, key)
			}
		}
		shell := load("lang/desktop/" + locale + ".json")
		config := load("lang/config/virtual_desktop/" + locale + ".json")
		for key := range baseConfig {
			if strings.HasPrefix(key, "config.virtual_desktop.disk_") && config[key] == "" {
				t.Errorf("%s: missing %s", locale, key)
			}
		}
		if shell["desktop.app_disk_management"] != app["disk_management.title"] ||
			config["config.virtual_desktop.disk_management_enabled_label"] != app["disk_management.title"] ||
			config["help.virtual_desktop.disk_management_enabled"] == "" {
			t.Errorf("%s: missing or mismatched disk management label", locale)
		}
	}
}

func TestDesktopDiskManagementBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, diskManagementBrowserFixture)
	})
	mux.HandleFunc("/setup", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, diskManagementConfigFixture)
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	browser := newSmokeBrowser(t)
	for _, theme := range []string{"standard", "fruity"} {
		for _, width := range []int{1280, 850, 430, 320} {
			t.Run(fmt.Sprintf("%s_%d", theme, width), func(t *testing.T) {
				page := browser.MustPage().Timeout(30 * time.Second)
				defer page.Close()
				page.MustSetViewport(width, 700, 1, false)
				page.MustNavigate(server.URL + "/fixture?theme=" + theme).MustWaitLoad()
				page.MustEval(diskManagementBrowserChecks)
			})
		}
	}
	t.Run("config_setup", func(t *testing.T) {
		page := browser.MustPage().Timeout(20 * time.Second)
		defer page.Close()
		page.MustNavigate(server.URL + "/setup").MustWaitLoad()
		page.MustEval(diskManagementConfigChecks)
		page.MustElement("#vd-disk-pairing-key").MustFocus()
		page.Keyboard.MustType(input.Space)
		for i := 0; i < 32; i++ {
			page.Keyboard.MustType(input.KeyA, input.KeyB)
		}
		page.Keyboard.MustType(input.Space)
		page.MustEval(`async () => {
            vaultAcknowledges = false;
            await vdCfgSaveDiskPairing();
            if (writes !== 1 || document.getElementById('vd-disk-pairing-key').value !== ' ' + fixtureKey + ' ' || document.getElementById('vd-disk-pairing-result').dataset.state !== 'error') throw new Error('Unconfirmed save looked successful');
            vaultAcknowledges = true;
            diskReason = '';
            await vdCfgSaveDiskPairing();
            if (writes !== 2 || sent?.key !== 'desktop_disk_service_token' || sent.value !== fixtureKey) throw new Error('Wrong Vault write');
            if (document.getElementById('vd-disk-pairing-key').value || document.getElementById('vd-disk-pairing-result').dataset.state !== 'success') throw new Error('Stored key remained visible or save failed');
            const result = document.getElementById('vd-disk-service-result');
            if (result.dataset.state !== 'success' || result.textContent !== t('config.virtual_desktop.disk_service_connected')) throw new Error('Save did not verify the connection');
        }`)
	})
}

func TestDesktopDiskManagementSetupNavigationBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	focusHelpers, err := diskManagementConfigFocusHelpers()
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, diskManagementBrowserFixture)
	})
	mux.HandleFunc("/config", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, strings.Replace(diskManagementSetupFocusFixture, "{{CONFIG_FOCUS_HELPERS}}", focusHelpers, 1))
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	browser := newSmokeBrowser(t)

	cases := []struct {
		name, reason, field, target string
	}{
		{name: "disabled", reason: "disk_disabled", field: "virtual_desktop.disk_management_enabled", target: ".vd-disk-management-toggle"},
		{name: "service_missing", reason: "disk_unavailable", field: "virtual_desktop.disk_service_setup", target: ".vd-disk-service-setup"},
	}
	for _, width := range []int{1280, 390} {
		for _, tc := range cases {
			t.Run(fmt.Sprintf("%s_%d", tc.name, width), func(t *testing.T) {
				page := browser.MustPage().Timeout(20 * time.Second)
				defer page.Close()
				page.MustSetViewport(width, 844, 1, false)
				page.MustNavigate(server.URL + "/fixture?theme=standard").MustWaitLoad()
				page.MustEval(`async () => {
                    await window.setup;
                    document.addEventListener('click', event => {
                        const link = event.target.closest('.dm-setup a');
                        if (!link) return;
                        event.preventDefault();
                        window.keyboardSetupHref = link.getAttribute('href');
                    }, true);
                }`)
				page.MustEval(`async reason => {
                    window.setDiskReason(reason);
                    for (let i = 0; i < 120; i++) {
                        if (!document.querySelector('[data-action=refresh]')?.disabled) break;
                        await new Promise(resolve => requestAnimationFrame(resolve));
                    }
                    document.querySelector('[data-action=refresh]').click();
                    for (let i = 0; i < 120; i++) {
                        const link = document.querySelector('.dm-setup a');
                        if (link && document.querySelector('.dm-setup [role=status]')?.textContent === diskLabels['disk_management.' + reason]) {
                            if (document.querySelectorAll('.dm-setup a').length !== 1 || document.querySelectorAll('.dm-setup [role=status]').length !== 1) {
                                throw new Error('Duplicate setup link or status for ' + reason);
                            }
                            return;
                        }
                        await new Promise(resolve => requestAnimationFrame(resolve));
                    }
                    throw new Error('Setup link did not settle for ' + reason);
                }`, tc.reason)
				page.MustElement(".dm-setup a").MustFocus()
				if err := page.Keyboard.Press(input.Enter); err != nil {
					t.Fatal(err)
				}
				gotHref := page.MustEval(`() => window.keyboardSetupHref`).String()
				wantHref := "/config#virtual_desktop?" + tc.field
				if gotHref != wantHref {
					t.Fatalf("keyboard activation selected %q, want %q", gotHref, wantHref)
				}
				page.MustNavigate(server.URL + gotHref).MustWaitLoad()
				page.MustEval(`async expected => {
                    await window.setup;
                    if (window.fetchCount !== 1) throw new Error('Config navigation performed an unexpected request');
                    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) throw new Error('Config overflows at this viewport');
                    const route = readConfigHash();
                    if (route.key !== 'virtual_desktop' || route.field !== expected.field) throw new Error('Wrong direct config route: ' + JSON.stringify(route));
                    let target = null;
                    for (let i = 0; i < 120; i++) {
                        target = document.querySelector(expected.selector);
                        const focusable = target?.querySelector('[data-path]') || target;
                        if (target?.classList.contains('pw-field-focus') && document.activeElement === focusable) break;
                        await new Promise(resolve => requestAnimationFrame(resolve));
                    }
                    if (!target?.classList.contains('pw-field-focus')) throw new Error('Target was not highlighted');
                    if (document.activeElement !== (target.querySelector('[data-path]') || target)) throw new Error('Target did not receive focus');
                    const style = getComputedStyle(target);
                    const rect = target.getBoundingClientRect();
                    if (style.outlineStyle === 'none' || style.outlineWidth !== '2px' || rect.top < 0 || rect.bottom > innerHeight) throw new Error('Focused target is not visibly framed in the viewport: ' + JSON.stringify({outlineStyle:style.outlineStyle, outlineWidth:style.outlineWidth, outlineColor:style.outlineColor, top:rect.top, bottom:rect.bottom, innerHeight, className:target.className}));
                    return true;
                }`, map[string]string{"field": tc.field, "selector": tc.target})
				for i := 0; i < 4; i++ {
					if page.MustEval(`() => document.activeElement?.id === 'vd-disk-pairing-key'`).Bool() {
						break
					}
					if err := page.Keyboard.Press(input.Tab); err != nil {
						t.Fatal(err)
					}
				}
				if !page.MustEval(`() => document.activeElement?.id === 'vd-disk-pairing-key'`).Bool() {
					t.Fatal("keyboard could not reach the service setup field")
				}
			})
		}
	}
}

func diskManagementConfigFocusHelpers() (string, error) {
	source, err := fs.ReadFile(Content, "js/config/main.js")
	if err != nil {
		return "", err
	}
	text := string(source)
	extract := func(startMarker, endMarker string) (string, error) {
		start := strings.Index(text, startMarker)
		if start < 0 {
			return "", fmt.Errorf("missing config helper %q", startMarker)
		}
		end := strings.Index(text[start:], endMarker)
		if end < 0 {
			return "", fmt.Errorf("missing config helper boundary %q", endMarker)
		}
		return text[start : start+end], nil
	}
	read, err := extract("function readConfigHash() {", "function handleConfigHashChange() {")
	if err != nil {
		return "", err
	}
	focus, err := extract("function focusConfigField(path) {", "function loadAdvancedSectionState() {")
	if err != nil {
		return "", err
	}
	a11y, err := extract("function syncToggleA11y(toggle) {", "function loadRecentSections() {")
	if err != nil {
		return "", err
	}
	return read + "\n" + a11y + "\n" + focus, nil
}

const diskManagementBrowserFixture = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/shared-variables.css"><link rel="stylesheet" href="/css/desktop-base.css">
<link rel="stylesheet" href="/css/desktop-materials.css"><link rel="stylesheet" href="/css/desktop-app-disk-management.css">
<div id="host" style="height:600px"></div>
<script src="/js/desktop/apps/disk-management.js"></script>
<script>
document.body.className = 'desktop-body';
document.body.dataset.theme = new URLSearchParams(location.search).get('theme');
const network = fetch;
const mounts = [];
const volumes = [
  {id:'root', name:'System', device:'/dev/sda1', format:'ext4', size:500000, protected:true, supported:true, paths:[{path:'/'}]},
  {id:'backup', name:'Backup USB', device:'/dev/sdb1', format:'exfat', size:1000000, supported:true, auto:true, paths:[]}
];
let requested = 0;
let writable = true;
let failRefresh = false;
let rejectSave = false;
let platform = 'linux';
let changes = 0;
window.addEventListener('aurago:disk-mounts', () => changes++);
let diskReason = 'disk_unavailable';
window.setDiskReason = value => { diskReason = value; };
let diskLabels;
window.fetch = async (url, opts = {}) => {
  if (!String(url).startsWith('/api/desktop/disk-management')) return network(url, opts);
  if (diskReason) return Response.json({reason:diskReason, inventory:null, writable:false});
  if (failRefresh && opts.method === 'GET') throw new TypeError('offline');
  if (opts.method === 'DELETE') {
    if (JSON.parse(opts.body).revision !== mounts[0].revision) throw new Error('Missing revision');
    requested++;
    mounts.shift();
  } else if (opts.method === 'PATCH') {
    requested++;
    if (rejectSave) return Response.json({code:'disk_busy'}, {status:409});
    Object.assign(mounts[0], JSON.parse(opts.body).assignment, { revision:2 });
  } else if (opts.method === 'POST') {
    requested++;
    const data = JSON.parse(opts.body);
    if (url.endsWith('/mounts')) mounts.push({...data.assignment, id:'saved-drive', revision:1, path:'/mnt/aurago/backup', status:'idle'});
    else if (url.endsWith('/unmount')) {
      mounts[0].status = 'idle';
      volumes[1].paths = [];
    } else if (url.endsWith('/mount')) {
      Object.assign(mounts[0], {status:'mounted', writable:false});
      volumes[1].paths = [{path:mounts[0].path, readonly:true, free:250000}];
    }
  }
  return Response.json({writable, inventory:{platform, drive_letters:'GH', mounts, disks:[{name:'SSD', size:500000, volumes:[volumes[0]]},{name:'USB',size:1000000,volumes:[volumes[1]]}]}});
};
window.setup = Promise.all(['/lang/disk_management/de.json', '/lang/desktop/de.json'].map(url => network(url).then(r => r.json()))).then(([app, shell]) => {
  diskLabels = {...app, ...shell};
  const esc = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  DiskManagementApp.render(document.querySelector('#host'), 'disk-window', {esc, t:key=>diskLabels[key]||key, openVolume:id=>window.opened=id});
});
</script>`

const diskManagementBrowserChecks = `async () => {
  await window.setup;
  const found = async selector => {
    for (let i=0;i<100;i++) {
      const el = document.querySelector(selector);
      if (el && !el.disabled) return el;
      await new Promise(resolve=>setTimeout(resolve, 25));
    }
    throw new Error('Missing ' + selector);
  };
  for (const reason of ['disk_disabled', 'disk_unavailable', 'disk_pairing', 'disk_pairing_rejected']) {
    if (diskReason !== reason) {
      diskReason = reason;
      (await found('[data-action=refresh]')).click();
    }
    const message = await found('.dm-setup [role=status]');
    if (message.textContent !== diskLabels['disk_management.' + reason]) throw new Error('Wrong setup message for ' + reason);
    const link = await found('.dm-setup a');
    const field = reason === 'disk_disabled' ? 'virtual_desktop.disk_management_enabled' : 'virtual_desktop.disk_service_setup';
    if (link.getAttribute('href') !== '/config#virtual_desktop?' + field || link.textContent !== diskLabels['desktop.open_config']) {
      throw new Error('Missing configuration link');
    }
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) throw new Error('Setup overflows horizontally');
  }
  diskReason = '';
  (await found('[data-action=refresh]')).click();
  const ready = () => found('.dm-window[aria-busy=false]');
  const action = async name => (await found('[data-action=' + name + ']')).click();
  const showList = async () => {
    await ready();
    if (!document.querySelector('.dm-drives').offsetWidth) await action('browse');
  };
  const choose = async key => {
    await showList();
    const item = await found('[data-action=select][data-key="' + key + '"]');
    if (!item.offsetWidth) throw new Error('Volume is hidden');
    item.click();
  };
  const checkWidth = () => {
    for (const el of document.querySelectorAll('html,.dm-window,.dm-detail,.dm-list,.dm-editor,.dm-record,dialog[open]')) {
      if (el.scrollWidth > el.clientWidth + 1) throw new Error('Horizontal overflow in ' + el.className);
    }
  };
  const input = (field, value) => {
    field.value = value;
    field.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const decide = async accept => {
    const dlg = await found('dialog[open]');
    if (document.activeElement.value !== 'cancel') throw new Error('Unsafe default focus');
    checkWidth();
    dlg.querySelector(accept ? '[value=accept]' : '[value=cancel]').click();
    await new Promise(resolve => dlg.addEventListener('close', resolve, {once:true}));
    await ready();
  };
  await showList();
  const field = await found('.dm-search input');
  input(field, 'unknown');
  if (document.querySelector('[data-action=select]')) throw new Error('Filter ignored');
  input(field, 'SDB1');
  if (document.querySelectorAll('[data-action=select]').length !== 1) throw new Error('Device search failed');
  await action('clear');
  checkWidth();
  await choose('0/0');
  if (document.querySelector('.dm-setup')) throw new Error('Setup stayed visible after pairing');
  if (document.querySelector('[data-action=add], meter')) throw new Error('Protected volume or unknown capacity');
  await choose('1/0');
  await action('add');
  const target = await found('input[name=target]');
  if (document.activeElement !== target) throw new Error('Mount editor lost focus');
  input(target, '../backup');
  if (target.checkValidity()) throw new Error('Invalid mount name accepted');
  input(target, 'backup');
  await choose('0/0');
  await decide(false);
  if ((await found('input[name=target]')).value !== 'backup') throw new Error('Lost draft');
  if (!document.querySelector('.dm-detail').offsetWidth) await action('browse');
  (await found('input[name=auto_mount]')).checked = true;
  (await found('input[name=show]')).checked = true;
  (await found('input[name=write]')).checked = true;
  checkWidth();
  (await found('.dm-editor button[type=submit]')).click();
  await action('mount');
  await action('open');
  if (window.opened !== 'saved-drive') throw new Error('File Manager lost mount identity');
  if ((await found('meter')).value !== 750000) throw new Error('Incorrect used capacity');
  const permissions = (await found('.dm-permissions')).textContent;
  if (!permissions.includes(diskLabels['disk_management.read_access']) || !permissions.includes(diskLabels['disk_management.auto'])) throw new Error('Wrong effective permissions');
  checkWidth();
  await action('unmount');
  await decide(false);
  if (requested !== 2) throw new Error('Cancelled unmount reached host');
  await action('unmount');
  await decide(true);
  await found('[data-action=mount]');
  if (requested !== 3 || changes !== 3) throw new Error('Duplicate or missing actions');
  await action('edit');
  input(await found('input[name=label]'), 'USB offline');
  rejectSave = true;
  (await found('.dm-editor button[type=submit]')).click();
  await ready();
  if ((await found('input[name=label]')).value !== 'USB offline' || changes !== 3) throw new Error('Lost failed draft');
  rejectSave = false;
  (await found('.dm-editor button[type=submit]')).click();
  await ready();
  if (mounts[0].label !== 'USB offline') throw new Error('Edit lost its target');
  writable = false;
  window.dispatchEvent(new CustomEvent('aurago:desktop-policy'));
  await ready();
  if (!document.querySelector('.dm-readonly') || document.querySelector('.dm-actions button:enabled')) throw new Error('Read-only policy ignored');
  writable = true;
  await action('refresh');
  await ready();
  failRefresh = true;
  await action('refresh');
  await ready();
  if (document.querySelector('.dm-actions button:enabled') || !document.querySelector('.dm-feedback[data-tone=error]')) throw new Error('Stale view still active');
  failRefresh = false;
  await action('refresh');
  await action('delete');
  await decide(false);
  if (requested !== 5) throw new Error('Cancelled delete reached host');
  await action('delete');
  await decide(true);
  if (mounts.length || requested !== 6 || changes !== 5) throw new Error('Wrong delete or revision');
  platform = 'windows';
  volumes[1].paths = [{path:'G:/Media', can_share:true, free:0}];
  await action('refresh');
  await action('share');
  if (!document.querySelector('input[name=target]').readOnly || !document.querySelector('input[name=show]').disabled) throw new Error('OS path must be fixed');
  await action('cancel');
  if ((await found('meter')).value !== 1000000) throw new Error('Zero free space ignored');
  await action('add');
  input(await found('input[name=target]'), 'media');
  const switchKind = async value => {
    const kind = await found('select[name=kind]');
    kind.value = value;
    kind.dispatchEvent(new Event('change', {bubbles:true}));
  };
  await switchKind('letter');
  if ((await found('select[name=target]')).value !== 'G') throw new Error('Configured drive letters missing');
  await switchKind('folder');
  if ((await found('input[name=target]')).value !== 'media') throw new Error('Folder draft lost');
  await action('cancel');
  await decide(true);
  if (document.querySelector('.dm-editor')) throw new Error('Failed to discard');
  const missing = {id:'lost', volume_id:'gone', label:'Archive', path:'/mnt/offline', status:'missing', kind:'folder', revision:3};
  mounts.push(missing);
  volumes[1].paths[0].free = volumes[1].size + 1;
  await action('refresh');
  await ready();
  if (document.querySelector('.dm-record, meter')) throw new Error('Unrelated assignment or impossible capacity shown');
  await choose('missing/lost');
  if (!document.querySelector('.dm-record [data-id=lost][data-action=delete]:enabled') ||
      document.querySelector('.dm-record [data-action=mount], .dm-record [data-action=edit]:enabled')) throw new Error('Wrong actions for absent drive');
  await action('refresh');
  await ready();
  if (!document.querySelector('.dm-record [data-id=lost]')) throw new Error('Refresh lost missing assignment');
  checkWidth();
  DiskManagementApp.dispose('disk-window');
}`

const diskManagementSetupFocusFixture = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/shared-variables.css"><link rel="stylesheet" href="/css/precision-workspace.css"><link rel="stylesheet" href="/css/config-workspace.css">
<main class="pw-page" data-workspace-page="config"><div id="content"></div></main>
<script src="/cfg/virtual_desktop.js"></script>
<script>{{CONFIG_FOCUS_HELPERS}}</script>
<script>
const network = fetch;
window.fetchCount = 0;
window.fetch = (url, opts = {}) => {
  if (opts.method && opts.method !== 'GET') throw new Error('Unexpected config write in navigation fixture');
  window.fetchCount++;
  return network(url, opts);
};
window.setup = fetch('/lang/config/virtual_desktop/de.json').then(response => response.json()).then(labels => {
  window.t = key => labels[key] || key;
  window.tOr = (key, fallback) => labels[key] || fallback;
  window.escapeHtml = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  window.escapeAttr = value => window.escapeHtml(value).replaceAll("'", '&#39;');
  window.cfgActionResult = {html: () => ''};
  const content = document.querySelector('#content');
  content.innerHTML = vdCfgToggleRow('config.virtual_desktop.disk_management_enabled_label', 'help.virtual_desktop.disk_management_enabled', false, 'virtual_desktop.disk_management_enabled') + vdCfgDiskService();
  enhanceConfigControls(content);
  const route = readConfigHash();
  if (route.key !== 'virtual_desktop') throw new Error('Wrong config section in route');
  focusConfigField(route.field);
});
</script>`

const diskManagementConfigFixture = `<!doctype html><meta charset="utf-8">
<div id="content"></div>
<script src="/js/config/state.js"></script>
<script src="/js/config/feedback.js"></script>
<script src="/cfg/virtual_desktop.js"></script>
<script>
window.AuraConfigState.init({});
window.AuraConfigState.bind(document);
let sent;
let writes = 0;
let diskReason = 'disk_pairing';
let vaultAcknowledges = true;
const fixtureKey = 'ab'.repeat(32);
const network = fetch;
window.fetch = async (url, opts = {}) => {
  if (url === '/api/vault/secrets' && opts.method === 'POST') {
    writes++;
    sent = JSON.parse(opts.body);
    return vaultAcknowledges ? Response.json({status:'ok'}) : new Response('<html>Sign in</html>');
  }
  if (url === '/api/desktop/disk-management') {
    return Response.json({reason:diskReason, inventory:diskReason ? null : {disks:[]}});
  }
  return network(url, opts);
};
window.setup = network('/lang/config/virtual_desktop/de.json').then(r => r.json()).then(labels => {
  window.t = key => labels[key] || key;
  window.escapeHtml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  document.querySelector('#content').innerHTML = vdCfgDiskService();
});
</script>`

const diskManagementConfigChecks = `async () => {
  await window.setup;
  const field = document.querySelector('#vd-disk-pairing-key');
  const save = document.querySelector('#vd-disk-pairing-result');
  const result = document.querySelector('#vd-disk-service-result');
  const label = key => t('config.virtual_desktop.' + key);
  if (field.type !== 'password' || field.value || field.hasAttribute('data-path')) throw new Error('Vault key must be write-only');
  if (!document.querySelector('#vd-disk-pairing-help a[href$="#host-setup"]')) throw new Error('Missing host setup guide');
  for (const reason of ['disk_disabled', 'disk_unsupported', 'disk_unavailable', 'disk_pairing', 'disk_pairing_rejected']) {
    diskReason = reason;
    await vdCfgCheckDiskService();
    if (result.dataset.state !== 'warning' || result.textContent !== label(reason)) throw new Error('Wrong check result for ' + reason);
  }
  field.value = 'incorrect';
  await vdCfgSaveDiskPairing();
  if (writes || save.dataset.state !== 'error') throw new Error('Invalid key reached the Vault');
}`
