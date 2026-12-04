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
			if strings.Contains(key, "disk_management") &&
				strings.Count(string(data), `"`+key+`":`) != 1 {
				t.Errorf("%s: duplicate disk management key %s", name, key)
			}
		}
		return messages
	}
	base := load("lang/disk_management/en.json")
	for _, locale := range locales {
		app := load("lang/disk_management/" + locale + ".json")
		for key := range base {
			if app[key] == "" {
				t.Errorf("%s: missing %s", locale, key)
			}
		}
		shell := load("lang/desktop/" + locale + ".json")
		config := load("lang/config/virtual_desktop/" + locale + ".json")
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
	server := httptest.NewServer(mux)
	defer server.Close()
	browser := newSmokeBrowser(t)
	for _, theme := range []string{"standard", "fruity"} {
		for _, width := range []int{1280, 430} {
			t.Run(fmt.Sprintf("%s_%d", theme, width), func(t *testing.T) {
				page := browser.MustPage().Timeout(20 * time.Second)
				defer page.Close()
				page.MustSetViewport(width, 700, 1, false)
				page.MustNavigate(server.URL + "/fixture?theme=" + theme).MustWaitLoad()
				page.MustEval(diskManagementBrowserChecks)
			})
		}
	}
}

const diskManagementBrowserFixture = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/shared-variables.css"><link rel="stylesheet" href="/css/desktop-app-disk-management.css">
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
window.fetch = async (url, opts = {}) => {
  if (!String(url).startsWith('/api/desktop/disk-management')) return network(url, opts);
  if (opts.method === 'POST') {
    requested++;
    const data = JSON.parse(opts.body);
    if (url.endsWith('/mounts')) mounts.push({...data.assignment, id:'saved-drive', revision:1, path:'/mnt/aurago/backup', status:'idle'});
    else if (url.endsWith('/unmount')) mounts[0].status = 'idle';
    else if (url.endsWith('/mount')) mounts[0].status = 'mounted';
  }
  return new Response(JSON.stringify({writable:true, inventory:{platform:'linux', mounts, disks:[{name:'SSD', size:500000, volumes:[volumes[0]]},{name:'USB',size:1000000,volumes:[volumes[1]]}]}}), {headers:{'Content-Type':'application/json'}});
};
window.setup = network('/lang/disk_management/en.json').then(r => r.json()).then(catalog => {
  const esc = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  DiskManagementApp.render(document.querySelector('#host'), 'disk-window', {esc, t:key=>catalog[key]||'Loading…', openVolume:id=>window.opened=id});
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
  (await found('[data-action=select][data-key="0/0"]')).click();
  if (document.querySelector('[data-action=add]')) throw new Error('System mount control');
  (await found('[data-action=select][data-key="1/0"]')).click();
  (await found('[data-action=add]')).click();
  (await found('input[name=target]')).value = 'backup';
  (await found('input[name=auto_mount]')).checked = true;
  (await found('input[name=show]')).checked = true;
  (await found('.dm-editor button[type=submit]')).click();
  (await found('[data-action=mount]')).click();
  (await found('[data-action=open]')).click();
  if (window.opened !== 'saved-drive') throw new Error('File Manager lost mount identity');
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) throw new Error('Window overflows horizontally');
  (await found('[data-action=unmount]')).click();
  await found('[data-action=mount]');
  if (requested !== 3) throw new Error('Duplicate or missing actions');
}`
