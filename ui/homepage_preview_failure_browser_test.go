package ui

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHomepageStudioFailedLocalPreviewBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if r.URL.Path == "/previewed" {
			_, _ = w.Write([]byte("<!doctype html><html><body><h1>Published website</h1></body></html>"))
			return
		}
		if r.URL.Path == "/homepage-preview/project/" {
			_, _ = w.Write([]byte("<!doctype html><html><body><h1>Selected project</h1></body></html>"))
			return
		}
		_, _ = w.Write([]byte(`<!doctype html><html><body><div id="hp-host" style="width:1200px;height:700px"></div></body></html>`))
	}))
	defer origin.Close()
	page := newSmokeBrowser(t).MustPage(origin.URL)
	defer page.MustClose()
	page.MustSetViewport(1440, 900, 1, false)
	for _, name := range []string{"preview", "sites", "history", "annotate", ""} {
		path := "js/desktop/apps/homepage-studio"
		if name != "" {
			path += "-" + name
		}
		if err := page.AddScriptTag("", readDesktopAssetText(t, path+".js")); err != nil {
			t.Fatal(err)
		}
	}
	if err := page.AddStyleTag("", readDesktopAssetText(t, "css/desktop-app-homepage-studio.css")); err != nil {
		t.Fatal(err)
	}
	mount := strings.Replace(homepageStudioSmokeMount, "preview_url: window.location.origin + '/previewed',", "preview_url: window.location.origin + '/previewed', local_preview: { available: !!window.__hpLocalAvailable, http_status: window.__hpLocalAvailable ? 200 : 404 },", 1)
	mount = strings.Replace(mount, "web_container: { running: false }", "web_container: { running: true }", 1)
	mount = strings.Replace(mount, "window.__hpCalls.push(url);", `window.__hpCalls.push(url);
		if (url.endsWith('/homepage/studio-preview?site_id=1')) return { available: true, url: '/homepage-preview/project/' };
		if (url.endsWith('/homepage/studio-preview?site_id=2')) return { available: false };
	`, 1)
	mount = strings.Replace(mount, "t: key => key,", `t: key => ({
		'homepage_studio.sites_reconcile': 'Abgleichen',
		'homepage_studio.sites_archive': 'Archivieren',
		'homepage_studio.sites_delete': 'Löschen',
		'homepage_studio.project_preview': 'Projektvorschau'
	}[key] || key),`, 1)
	sites := strings.Replace(homepageStudioSmokeSites, `"provider": "vercel"`, `"provider": "caddy", "url": "http://localhost:8080/", "status": "active" }, { "provider": "vercel"`, 1)
	page.MustEval(mount, sites)
	assertUnavailable := func() {
		t.Helper()
		page.MustWait(`() => document.querySelector('.vd-hp-status-dot.offline') !== null`)
		result := page.MustEval(`() => {
 const placeholder = document.querySelector('.vd-hp-preview-placeholder');
 const rect = placeholder.getBoundingClientRect();
 const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
 return { frames: document.querySelectorAll('.vd-hp-preview-iframe').length,
  visible: rect.width > 0 && rect.height > 0 && placeholder.contains(hit),
  rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
  hit: hit ? hit.outerHTML.slice(0, 300) : '',
  frameDisplay: getComputedStyle(document.querySelector('.vd-hp-preview-frame')).display,
  status: document.querySelector('.vd-hp-status-pill').textContent,
  externalDisabled: document.querySelector('[id^="hp-external-"]').disabled,
  loadingHidden: document.querySelector('.vd-hp-preview-loading').hidden,
  loadingAriaHidden: document.querySelector('.vd-hp-preview-loading').getAttribute('aria-hidden'),
  loadingDisplay: getComputedStyle(document.querySelector('.vd-hp-preview-loading')).display,
  loadingActive: document.querySelector('.vd-hp-preview-loading').classList.contains('active') };
}`)
		if result.Get("frames").Int() != 0 || !result.Get("visible").Bool() || !result.Get("externalDisabled").Bool() || !strings.Contains(result.Get("status").Str(), "404") || !result.Get("loadingHidden").Bool() || result.Get("loadingAriaHidden").Str() != "true" || result.Get("loadingDisplay").Str() != "none" || result.Get("loadingActive").Bool() {
			t.Fatalf("failed publication must show a visible explanation: %s", result.JSON("", ""))
		}
	}
	assertUnavailable()
	for _, device := range []string{"mobile", "tablet", "desktop"} {
		page.MustEval(`device => document.querySelector('[data-hp-device="' + device + '"]').click()`, device)
		page.MustWait(`device => document.querySelector('[data-hp-stage]').dataset.device === device`, device)
		assertUnavailable()
	}
	page.MustEval(`() => { window.__hpLocalAvailable = true; document.querySelector('[id^="hp-refresh-"]').click(); }`)
	page.MustWait(`() => document.querySelector('.vd-hp-preview-iframe') !== null && document.querySelector('.vd-hp-status-dot.online') !== null`)
	frame := page.MustElement(".vd-hp-preview-iframe").MustFrame()
	if text := frame.MustElement("h1").MustText(); text != "Published website" {
		t.Fatalf("recovered preview rendered %q", text)
	}
	page.MustWait(`() => {
 const loading = document.querySelector('.vd-hp-preview-loading');
 return loading.hidden && loading.getAttribute('aria-hidden') === 'true';
}`)
	page.MustEval(`() => { window.__hpLocalAvailable = false; document.querySelector('[id^="hp-refresh-"]').click(); }`)
	assertUnavailable()
	page.MustEval(`() => {
		document.querySelector('.vd-hp-studio').style.setProperty('--hp-inspector-w', '248px');
		document.querySelector('[data-site-id="1"]').click();
	}`)
	page.MustWait(`() => document.querySelector('.vd-hp-preview-iframe')?.src.endsWith('/homepage-preview/project/')`)
	if text := page.MustElement(".vd-hp-preview-iframe").MustFrame().MustElement("h1").MustText(); text != "Selected project" {
		t.Fatalf("project preview rendered %q", text)
	}
	if state := page.MustEval(`() => {
		const card = document.querySelector('[data-site-id="1"]');
		const buttons = [...card.querySelectorAll('.vd-hp-site-actions button')];
		const cardRect = card.getBoundingClientRect();
		const paneRect = card.closest('.vd-hp-sites-list').getBoundingClientRect();
		return {count: buttons.length, loopbackLink: !!card.querySelector('a[href*="localhost"]'), fits: buttons.every(button => {
			const rect = button.getBoundingClientRect();
			return rect.width > 0 && rect.left >= cardRect.left && rect.right <= Math.min(cardRect.right, paneRect.right);
		})};
	}`); state.Get("count").Int() != 3 || state.Get("loopbackLink").Bool() || !state.Get("fits").Bool() {
		t.Fatalf("unexpected narrow inspector state: %s", state.JSON("", ""))
	}
	page.MustEval(`() => document.querySelector('[data-site-id="2"]').click()`)
	assertUnavailable()
}
