package ui

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

func operationalFixture(t *testing.T, browser *rod.Browser, route, template, section string, replies map[string]string) *rod.Page {
	t.Helper()
	words := map[string]string{}
	locales := []string{"common", section}
	if section == "media" {
		locales = append(locales, "gallery", "chat")
	} else if section == "knowledge" {
		locales = append(locales, "config")
	}
	for _, locale := range locales {
		if err := json.Unmarshal(mustReadUIFile(t, "lang/"+locale+"/de.json"), &words); err != nil {
			t.Fatal(err)
		}
	}
	data, err := json.Marshal(map[string]any{"systemLang": "de", "i18n": words})
	if err != nil {
		t.Fatal(err)
	}
	html := renderUIPageWith(t, template, uiPageOptions{Lang: "de", TemplateDataJSON: string(data), I18N: words})
	assets := http.FileServer(http.FS(Content))
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == route:
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write([]byte(html))
		case r.URL.Path == "/audio.wav":
			// Three silent seconds, mono unsigned PCM at 8 kHz.
			w.Header().Set("Content-Type", "audio/wav")
			_, _ = w.Write([]byte("RIFF\xe4\x5d\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x40\x1f\x00\x00\x40\x1f\x00\x00\x01\x00\x08\x00data\xc0\x5d\x00\x00" + strings.Repeat("\x80", 24000)))
		case strings.HasPrefix(r.URL.Path, "/api/"):
			w.Header().Set("Content-Type", "application/json")
			if r.Method != http.MethodGet {
				http.Error(w, "read-only fixture", http.StatusMethodNotAllowed)
				return
			}
			body := replies[r.URL.Path]
			if mediaType := r.URL.Query().Get("type"); mediaType != "" {
				key := r.URL.Path + "?type=" + mediaType
				if offset := r.URL.Query().Get("offset"); offset != "" && offset != "0" {
					key += "&offset=" + offset
				}
				if typed := replies[key]; typed != "" {
					body = typed
				}
			}
			if body == `{"error":"Invasion Control is disabled"}` {
				w.WriteHeader(http.StatusServiceUnavailable)
			}
			if r.URL.Query().Get("q") == "nomatch" {
				body = "[]"
			}
			if more := replies[r.URL.Path+"?offset="+r.URL.Query().Get("offset")]; more != "" {
				body = more
			}
			if body == "" {
				body = "[]"
			}
			_, _ = w.Write([]byte(body))
		default:
			assets.ServeHTTP(w, r)
		}
	}))
	t.Cleanup(server.Close)
	page := browser.MustPage()
	t.Cleanup(func() { _ = page.Close() })
	page.MustSetViewport(390, 844, 1, false)
	return page.Timeout(20 * time.Second).MustNavigate(server.URL + route).MustWaitLoad()
}

func TestOperationalChatKeyboardBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := operationalFixture(t, browser, "/", "index.html", "chat", map[string]string{
		"/api/auth/status":           `{"enabled":true,"authenticated":true}`,
		"/api/warnings":              `{"warnings":[{"id":"sec_agentmail_relay_no_senders","category":"security","severity":"warning","title":"AgentMail: relay has no allowed senders","description":"No senders."},{"id":"sec_fritzbox_plaintext_sessions","category":"security","severity":"warning","title":"Fritz!Box control over plain HTTP","description":"Plain HTTP."}]}`,
		"/api/integrations/webhosts": `{"webhosts":[{"id":"exam","name":"Server A","url":"https://example.invalid/","status":"running"},{"id":"manifest","name":"Manifest"}]}`,
	})
	page.MustWait(`()=>document.querySelector('#radialLogout:not(.is-hidden)') && document.querySelector('#warnings-badge').textContent==='2'`)
	for _, width := range []int{360, 375, 390, 412, 768, 820, 1024, 1440} {
		page.MustSetViewport(width, 900, 1, false)
		if blocked := page.MustEval(`() => [...document.querySelectorAll('#logout-btn,#warnings-btn,#radialTrigger,#personality-mobile-btn')].filter(el=>{
			const r = el.getBoundingClientRect();
			if (!r.width || !r.height) return false;
			const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
			return !el.contains(hit);
		}).map(el=>el.id).join(',')`).Str(); blocked != "" {
			t.Errorf("controls blocked at %d: %s", width, blocked)
		}
	}
	focused := func(id string) {
		t.Helper()
		if got := page.MustEval(`()=>document.activeElement?.id || document.activeElement?.tagName`).Str(); got != id {
			t.Fatalf("focused %q, want %q", got, id)
		}
	}
	page.MustElement("#radialTrigger").MustClick()
	page.Keyboard.MustType(input.Tab)
	if !page.MustEval(`()=>!!document.activeElement.closest('.radial-items')`).Bool() {
		t.Fatal("menu not reachable")
	}
	page.Keyboard.MustType(input.Escape)
	focused("radialTrigger")
	page.Keyboard.MustType(input.Tab)
	focused("session-toggle-btn")
	for _, id := range []string{"session", "integrations"} {
		page.MustElement("#" + id + "-toggle-btn").MustClick()
		focused(id + "-drawer-close")
		if id == "integrations" {
			page.MustWait(`()=>document.querySelector('.integration-open')?.getAttribute('aria-label')?.includes('Server A') && document.querySelector('#integrations-list').innerText.includes('Keine Webadresse')`)
		}
		page.Keyboard.MustType(input.Tab, input.Escape)
		focused(id + "-toggle-btn")
		if !page.MustEval(`id=>document.getElementById(id+'-drawer').inert`, id).Bool() {
			t.Fatal("closed drawer operable")
		}
	}
	for i := 0; i < 2; i++ {
		page.MustElement("#warnings-btn").MustClick()
		page.MustWait(`()=>document.activeElement.id==='warnings-close' && !!document.querySelector('#warnings-overlay[role=dialog][aria-modal=true]')`)
		page.Keyboard.MustType(input.Tab)
		if !page.MustEval(`()=> {
			const root=document.getElementById('warnings-overlay');
			const text=root.innerText;
			return root.contains(document.activeElement)&&text.includes('Quarantäne')&&text.includes('HTTPS')&&
				!text.includes('Plain HTTP.')&&root.querySelectorAll('details:not([open])').length===2;
		}`).Bool() {
			t.Fatal("warning focus, copy or details")
		}
		page.Keyboard.MustType(input.Escape)
		focused("warnings-btn")
	}
}

func TestOperationalContainersAndInvasionBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	t.Run("targets and lifecycle", func(t *testing.T) {
		page := operationalFixture(t, browser, "/containers", "containers.html", "containers", map[string]string{
			"/api/containers": `{"status":"ok","containers":[
				{"id":"abc","names":["/first"],"state":"running","status":"Up About an hour (healthy)"},
				{"id":"def","names":["/second"],"state":"exited","status":"Exited (137) 2 hours ago"},
				{"id":"ghi","names":["/third"],"state":"created","status":"Created"}]}`,
		})
		page.MustWait(`() => document.querySelectorAll('.ct-card').length === 3`)
		for _, width := range []int{390, 1280} {
			page.MustSetViewport(width, 844, 1, false)
			if !page.MustEval(`() => {
				const cards = [...document.querySelectorAll('.ct-card')];
				const states = cards.map(c => c.querySelector('.ct-card-state'));
				return states[0].textContent.includes('1 Stunde') && states[0].textContent.includes('Intakt') &&
					states[1].textContent.includes('137') && states[1].textContent.includes('vor 2 Stunden') &&
					states[1].title === 'Exited (137) 2 hours ago' && states[2].textContent === 'Erstellt' &&
					cards.every(c => {
						const name = c.querySelector('.ct-card-name').textContent;
						const buttons = [...c.querySelectorAll('.ct-card-actions button')];
						return c.getAttribute('role') === 'group' && c.getAttribute('aria-label') === name &&
							buttons.length >= 5 && buttons.every(b => b.getAttribute('aria-label') === b.innerText.trim() + ' · ' + name);
					});
			}`).Bool() {
				t.Fatalf("container action or status at %d: %s", width, page.MustElement("#ct-grid").MustText())
			}
			page.MustElement("#ct-search").MustInput("first")
			page.MustWait(`() => document.querySelectorAll('.ct-card').length === 1`)
			page.MustEval(`() => { const el = document.getElementById('ct-search'); el.value = ''; el.dispatchEvent(new Event('input',{bubbles:true})); }`)
			page.MustWait(`() => document.querySelectorAll('.ct-card').length === 3`)
		}
	})
	t.Run("invasion disabled survives search and tab switch", func(t *testing.T) {
		page := operationalFixture(t, browser, "/invasion", "invasion_control.html", "invasion", map[string]string{
			"/api/invasion/nests": `{"error":"Invasion Control is disabled"}`, "/api/invasion/eggs": "[]",
		})
		page.MustWait(`() => document.querySelector('#invasion-unavailable').innerText.includes('ausgeschaltet')`)
		page.MustElement("#invasion-search").MustInput("missing")
		page.MustElement("#tab-eggs").MustClick()
		if !page.MustEval(`() => document.querySelector('#invasion-unavailable').getBoundingClientRect().height > 0 &&
			['btn-create','nest-save-btn','egg-save-btn'].every(id => document.getElementById(id).disabled) &&
			['nests','eggs'].every(kind => document.getElementById(kind+'-empty').getBoundingClientRect().height === 0)`).Bool() {
			t.Fatal("disabled state lost during navigation")
		}
	})
	t.Run("empty invasion is editable", func(t *testing.T) {
		page := operationalFixture(t, browser, "/invasion", "invasion_control.html", "invasion", nil)
		page.MustWait(`() => !document.getElementById('btn-create').disabled`)
		page.MustElement("#btn-create").MustClick()
		page.MustWait(`() => document.querySelector('#nest-save-btn').getBoundingClientRect().height && !document.querySelector('#nest-save-btn').disabled`)
	})
}

func TestOperationalMediaAndKnowledgeBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	checkTabs := func(t *testing.T, page *rod.Page, selector string) {
		t.Helper()
		for _, width := range []int{390, 1280} {
			page.MustSetViewport(width, 844, 1, false)
			tabs := page.MustElements(selector)
			if len(tabs) < 4 {
				t.Fatalf("expected tabs for %s", selector)
			}
			tabs.First().MustClick()
			for i := range tabs {
				page.Keyboard.MustType(input.ArrowRight)
				want := tabs[(i+1)%len(tabs)].MustAttribute("id")
				got := page.MustEval(`() => {
					const el = document.activeElement;
					const panel = document.getElementById(el.getAttribute('aria-controls'));
					return el.getAttribute('aria-selected') === 'true' && el.classList.contains('active') &&
						panel?.classList.contains('active') && panel.getClientRects().length > 0 ? el.id : JSON.stringify({
							focus:el.id, selected:el.getAttribute('aria-selected'), active:el.className,
							panel:panel?.className, visible:panel?.getClientRects().length, display:panel && getComputedStyle(panel).display,
							selectedTab:document.querySelector('[role=tab][aria-selected=true]')?.id
						});
				}`).String()
				if want == nil || *want != got {
					t.Fatalf("%s width %d step %d: focus and selection %q, want %v", selector, width, i+1, got, tabs[(i+1)%len(tabs)].MustProperty("id").String())
				}
			}
		}
	}
	t.Run("knowledge tab arrows", func(t *testing.T) {
		page := operationalFixture(t, browser, "/knowledge", "knowledge.html", "knowledge", nil)
		checkTabs(t, page, ".kc-tabs [role=tab]")
	})
	t.Run("knowledge files, labels, counts and device values", func(t *testing.T) {
		page := operationalFixture(t, browser, "/knowledge", "knowledge.html", "knowledge", map[string]string{
			"/api/knowledge":    `[{"name":"File's long repeated-name-for-mobile-viewports.txt","size":5122,"modified":"2026-01-02T03:04:05Z"}]`,
			"/api/devices":      `[{"id":"device1","name":"Example","type":"lab-host","protocol":"rdp","port":0,"ip_address":"192.0.2.1"}]`,
			"/api/contacts":     `[{"id":"contact1","name":"Example"}]`,
			"/api/credentials":  `[{"id":"cred1","name":"Example","type":"ssh"}]`,
			"/api/appointments": `[{"id":"appt1","title":"Example","status":"completed"}]`,
			"/api/todos":        `[{"id":"task1","title":"Example","status":"done"}]`,
		})
		if missing := page.MustEval(`() => [...document.querySelectorAll('.modal-overlay input:not([type=hidden]), .modal-overlay textarea, .modal-overlay select')]
			.filter(el => !el.getAttribute('aria-label') && !el.hasAttribute('aria-labelledby') && ![...el.labels].some(l=>l.textContent.trim()))
			.map(el => el.id).join(',')`).String(); missing != "" {
			t.Fatalf("missing field labels: %s", missing)
		}
		page.MustElement("#tab-files").MustClick()
		page.MustWait(`() => document.querySelectorAll('#files-tbody .kc-icon-btn').length === 3`)
		for _, width := range []int{390, 600, 1280} {
			page.MustSetViewport(width, 844, 1, false)
			if !page.MustEval(`() => {
				const table = document.querySelector('#files-table');
				return table.parentNode.scrollWidth <= table.parentNode.clientWidth + 1 &&
					[...table.querySelectorAll('td.kc-actions .kc-icon-btn')].every(button => {
						const rect = button.getBoundingClientRect();
						return button.getAttribute('aria-label')?.includes("File's") && rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth;
					});
			}`).Bool() {
				t.Fatalf("file action visibility at width %d", width)
			}
		}
		for _, tab := range []string{"files", "devices", "contacts", "credentials", "appointments", "todos"} {
			page.MustElement("#tab-" + tab).MustClick()
			page.MustWait(`name => document.getElementById('count-'+name).textContent === '1'`, tab)
			page.MustElement("#" + tab + "-search").MustInput("nomatch")
			page.MustWait(`name => document.getElementById(name+'-empty').querySelector('[data-clear-filter]')?.getClientRects().length > 0`, tab)
			if !page.MustEval(`name => document.getElementById('count-'+name).textContent === '1' &&
				document.getElementById(name+'-empty').querySelector('.kc-empty-cta').getClientRects().length === 0`, tab).Bool() {
				t.Fatalf("empty filter for %s concealed totals or offered creation", tab)
			}
			page.MustElement("#" + tab + "-empty [data-clear-filter]").MustClick()
			page.MustWait(`name => document.getElementById(name+'-empty').getClientRects().length === 0 && document.getElementById(name+'-search').value === ''`, tab)
		}
		page.MustElement("#tab-devices").MustClick()
		if !page.MustEval(`() => {
			editDevice('device1');
			return document.getElementById('device-type').value === 'lab-host' && document.getElementById('device-port').value === '0';
		}`).Bool() {
			t.Fatal("knowledge editor dropped a custom device type or port zero")
		}
	})
	t.Run("media keeps the current page and focus on paging failure", func(t *testing.T) {
		page := operationalFixture(t, browser, "/media", "media.html", "media", map[string]string{
			"/api/image-gallery":           `{"status":"ok","images":[{"id":1,"filename":"first.png"}],"total":65}`,
			"/api/image-gallery?offset=30": `{"status":"error","message":"Offline"}`,
			"/api/image-gallery?offset=60": `{"status":"ok","images":[{"id":61,"filename":"should-not-skip.png"}],"total":65}`,
		})
		page.MustWait(`() => document.querySelectorAll('.gallery-card').length === 1`)
		for range 2 {
			page.MustElement("#gallery-next").MustClick()
			page.MustWait(`() => document.querySelector('#gallery-grid').innerText.includes('Offline')`)
			if page.MustEval(`() => document.activeElement?.id`).String() != "gallery-next" {
				t.Fatal("failed page request took focus from its retry control")
			}
		}
	})
	t.Run("media grid, paging, tabs and seek", func(t *testing.T) {
		images := make([]map[string]any, 33)
		for i := range images {
			images[i] = map[string]any{"id": i + 1, "filename": "test.png", "prompt": "Example"}
		}
		imagePage := func(first, last int) string {
			b, _ := json.Marshal(map[string]any{"status": "ok", "images": images[first:last], "total": len(images)})
			return string(b)
		}
		page := operationalFixture(t, browser, "/media", "media.html", "media", map[string]string{
			"/api/image-gallery":           imagePage(0, 30),
			"/api/image-gallery?offset=30": imagePage(30, 33),
			"/api/media":                   `{"status":"ok","items":[{"id":1,"filename":"test.wav","web_path":"/audio.wav","format":"wav","media_type":"audio"}],"total":1}`,
		})
		page.MustWait(`() => document.querySelectorAll('.gallery-card').length === 30`)
		page.MustElement("#gallery-next").MustClick()
		page.MustWait(`() => document.querySelectorAll('.gallery-card').length === 3`)
		if !page.MustEval(`() => {
			const rect = document.querySelector('.gallery-card').getBoundingClientRect();
			return rect.top >= 0 && rect.top < innerHeight && document.activeElement.id === 'panel-images' &&
				!document.querySelector('.media-skeleton-grid');
		}`).Bool() {
			t.Fatal("page 2 is outside the viewport, retained placeholders or lost focus", page.MustEval(`() => JSON.stringify({
				focus:document.activeElement.id, top:document.querySelector('.gallery-card').getBoundingClientRect().top,
				bottom:document.querySelector('.gallery-card').getBoundingClientRect().bottom,
				height:innerHeight, skeletons:document.querySelectorAll('.media-skeleton-grid').length
			})`).String())
		}
		checkTabs(t, page, ".media-tabs [role=tab]")
		page.MustElement("#tab-audio").MustClick()
		page.MustWait(`() => document.querySelector('.audio-progress-bar')?.getAttribute('aria-valuemax') === '3'`)
		page.MustEval(`() => document.querySelector('.audio-play-btn').focus()`)
		page.Keyboard.MustType(input.Tab, input.ArrowRight)
		if !page.MustEval(`() => document.activeElement.getAttribute('role') === 'slider' &&
			document.activeElement.getAttribute('aria-valuenow') === '1' &&
			document.activeElement.getAttribute('aria-valuetext') === '0:01 von 0:03' &&
			!document.querySelector('.media-skeleton-grid')`).Bool() {
			t.Fatal("audio seek did not expose the new position or a media placeholder remained")
		}
		if !page.MustEval(`async () => {
			switchTab('images');
			const pending = galleryFirst();
			switchTab('audio');
			toggleMediaItemSelection('audio', '1', {id: 1}, true);
			return await pending && isMediaItemSelected('audio', '1') && selectedMediaCount() === 1;
		}`).Bool() {
			t.Fatal("late image page change cleared the new audio selection")
		}
		if !page.MustEval(`async () => {
			const originalConfirm = window.showConfirm, originalFetch = window.fetch;
			let release;
			try {
				window.showConfirm = async () => true;
				window.fetch = (url, opts) => url === '/api/media/bulk-delete'
					? new Promise(resolve => { release = () => resolve(new Response('{"status":"ok","deleted":1}')); })
					: originalFetch(url, opts);
				const pending = deleteSelectedMediaItems();
				await Promise.resolve();
				switchTab('images');
				toggleMediaItemSelection('images', ':1', {id: 1}, true);
				release();
				await pending;
				return isMediaItemSelected('images', ':1') && selectedMediaCount() === 1;
			} finally { window.fetch = originalFetch; window.showConfirm = originalConfirm; }
		}`).Bool() {
			t.Fatal("late audio deletion cleared the new image selection")
		}
	})
}

func TestOperationalFormsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	t.Run("mission runner, switches and trigger state", func(t *testing.T) {
		page := operationalFixture(t, browser, "/missions/v2", "missions_v2.html", "missions", map[string]string{
			"/api/missions/v2":                `{"missions":[]}`,
			"/api/missions/v2/remote-targets": `{"targets":[{"nest_id":"1","egg_id":"2","nest_name":"Verbundener Fernzugriff","egg_name":"Entfernter Testrechner mit langem Namen"}]}`,
		})
		page.MustElement(".missions-filter-btn[data-filter=triggered]").MustClick()
		page.MustElement("#missions-clear-filter").MustClick()
		page.MustWait(`() => document.querySelector('#filter-all').getAttribute('aria-pressed') === 'true'`)
		page.MustElement("#open-mission-modal-btn").MustClick()
		page.MustWait(`() => document.querySelector('#remote-target-select').options.length === 2`)
		page.MustEval(`() => document.querySelector('input[name=runner-type][value=local]').focus()`)
		page.Keyboard.MustType(input.ArrowRight, input.Tab)
		if got := page.MustEval(`() => {
			const select = document.querySelector('#remote-target-select'), box = select.getBoundingClientRect();
			const dialog = document.querySelector('#modal .modal-body');
			return [document.activeElement.id, dialog.scrollLeft, box.left >= 0 && box.right <= innerWidth].join('/');
		}`).String(); got != "remote-target-select/0/true" {
			t.Fatalf("mobile runner focus/scroll/visibility = %s", got)
		}
		if !page.MustEval(`() => ['mission-locked','mission-auto-prepare','require-success'].every(id =>
			Array.from(document.getElementById(id).labels).some(label => label.textContent.trim()))`).Bool() {
			t.Fatal("unnamed mission switch")
		}
		if !page.MustEval(`() => {
			document.querySelector('[data-runner-type=local]').click();
			document.querySelector('[data-exec-type=triggered]').click();
			const buttons = [...document.querySelectorAll('.trigger-type-btn')];
			return buttons.length >= 16 && buttons.every(button => {
				button.click();
				return button.getAttribute('aria-pressed') === 'true' &&
					document.querySelectorAll('.trigger-type-btn[aria-pressed=true]').length === 1 &&
					button.classList.contains('active');
			});
		}`).Bool() {
			t.Fatal("mission trigger selection mismatch")
		}
	})
	t.Run("Invasion dependency only blocks affected missions", func(t *testing.T) {
		page := operationalFixture(t, browser, "/missions/v2", "missions_v2.html", "missions", map[string]string{
			"/api/missions/v2":                `{"missions":[]}`,
			"/api/missions/v2/remote-targets": `{"targets":[]}`,
			"/api/invasion/nests":             `{"error":"Invasion Control is disabled"}`,
			"/api/invasion/eggs":              "[]",
		})
		page.MustElement("#open-mission-modal-btn").MustClick()
		page.MustWait(`() => document.querySelector('[data-invasion-hint=remote]').textContent.includes('Invasion ist deaktiviert')`)
		if !page.MustEval(`() => {
			const save = document.querySelector('#mission-save-btn');
			if (save.disabled) return false;
			document.querySelector('[data-runner-type=remote]').click();
			if (!save.disabled || !document.querySelector('#remote-target-select').disabled ||
				!document.querySelector('[data-invasion-hint=remote]').offsetHeight) return false;
			document.querySelector('[data-runner-type=local]').click();
			if (save.disabled) return false;
			document.querySelector('[data-exec-type=triggered]').click();
			for (const type of ['egg_hatched','nest_cleared']) {
				document.querySelector('[data-trigger=' + type + ']').click();
				const box = document.querySelector('#trigger-' + type);
				if (!save.disabled || !box.querySelector('select').disabled ||
					!box.querySelector('[data-invasion-hint]').offsetHeight) return false;
			}
			document.querySelector('[data-exec-type=manual]').click();
			return !save.disabled;
		}`).Bool() {
			t.Fatal("Invasion blocked unrelated runs or left an affected run enabled")
		}
	})
	t.Run("saved Invasion filters survive option loading", func(t *testing.T) {
		page := operationalFixture(t, browser, "/missions/v2", "missions_v2.html", "missions", map[string]string{
			"/api/missions/v2": `{"missions":[
				{"id":"known","name":"Known","priority":"normal","enabled":true,"execution_type":"triggered","trigger_type":"egg_hatched","trigger_config":{"egg_id":"e1","nest_id":"n1"}},
				{"id":"missing","name":"Missing","priority":"normal","enabled":true,"execution_type":"triggered","trigger_type":"nest_cleared","trigger_config":{"nest_id":"gone"}}]}`,
			"/api/invasion/nests": `[{"id":"n1","name":"Nest"}]`,
			"/api/invasion/eggs":  `[{"id":"e1","name":"Egg"}]`,
		})
		page.MustElement("button[data-mission-id=known][data-mission-action=toggle-expand]").MustClick()
		page.MustElement("button[data-mission-id=known][data-mission-action=open-edit]").MustClick()
		page.MustWait(`() => !document.querySelector('#egg-hatched-egg-select').disabled &&
			document.querySelector('#egg-hatched-egg-select').value === 'e1' &&
			document.querySelector('#egg-hatched-nest-select').value === 'n1' &&
			!document.querySelector('#mission-save-btn').disabled`)
		page.MustElement("#mission-modal-cancel-btn").MustClick()
		page.MustElement("button[data-mission-id=missing][data-mission-action=toggle-expand]").MustClick()
		page.MustElement("button[data-mission-id=missing][data-mission-action=open-edit]").MustClick()
		page.MustWait(`() => document.querySelector('#trigger-nest_cleared [data-invasion-hint]').textContent.includes('nicht geladen') &&
			document.querySelector('#mission-save-btn').disabled && document.querySelector('#nest-cleared-nest-select').disabled`)
	})
	t.Run("filtered sheets and final attachment focus", func(t *testing.T) {
		page := operationalFixture(t, browser, "/cheatsheets", "cheatsheets.html", "cheatsheets", map[string]string{
			"/api/cheatsheets":          `[{"id":"1","name":"Example","content":"Text","created_by":"user"},{"id":"2","name":"Alpha","created_by":"agent"},{"id":"3","name":"Beta","created_by":"agent"}]`,
			"/api/knowledge":            `[{"name":"sample.txt","extension":"txt","size":4},{"name":"notes.md","extension":"md","size":8}]`,
			"/api/knowledge/sample.txt": "Test",
			"/api/knowledge/notes.md":   "More notes",
		})
		page.MustWait(`() => document.querySelector('#sheets-count-user').textContent === '1' && document.querySelector('#sheets-count-agent').textContent === '2'`)
		page.MustElement("#tab-agent").MustClick()
		page.MustElement("#cheatsheets-search").MustInput("missing")
		page.MustWait(`() => document.querySelector('#sheets-count-agent').textContent === '0 / 2' && document.querySelector('#sheets-empty-agent h3').textContent.includes('missing')`)
		page.MustElement("#tab-user").MustClick()
		page.MustWait(`() => document.querySelector('#sheets-count-user').textContent === '0 / 1' && document.querySelector('#sheets-empty-user h3').textContent.includes('missing')`)
		page.MustElement("#sheets-empty-user [data-clear-search]").MustClick()
		page.MustWait(`() => document.activeElement.id === 'cheatsheets-search' && !document.activeElement.value &&
			document.querySelector('#sheets-count-user').textContent === '1' && document.querySelector('#sheets-count-agent').textContent === '2'`)
		page.MustElement("#btn-create").MustClick()
		if err := (proto.AccessibilityEnable{}).Call(page); err != nil {
			t.Fatal(err)
		}
		for _, field := range []struct{ id, name string }{
			{"sheet-name", "Name"}, {"sheet-content", "Inhalt (Markdown)"}, {"sheet-abstract", "Kurzbeschreibung"},
		} {
			el := page.MustElement("#" + field.id)
			el.MustInput("Probe")
			if !el.MustEval(`function(name) {
				const label = this.labels[0];
				return this.value === 'Probe' && label?.getClientRects().length && label.innerText.trim() === name;
			}`, field.name).Bool() {
				t.Errorf("%s lost its visible label after input", field.id)
			}
			tree, err := (proto.AccessibilityGetPartialAXTree{ObjectID: el.Object.ObjectID, FetchRelatives: false}).Call(page)
			if err != nil {
				t.Fatal(err)
			}
			if len(tree.Nodes) == 0 || tree.Nodes[0].Ignored || tree.Nodes[0].Name == nil || tree.Nodes[0].Name.Value.Str() != field.name {
				t.Errorf("%s does not expose %q as its accessible name", field.id, field.name)
			}
		}
		for _, width := range []int{390, 1280, 320} {
			page.MustSetViewport(width, 780, 1, false)
			page.MustElement("#sheet-abstract").MustFocus()
			for _, id := range []string{"sheet-active", "sheet-delete-locked"} {
				page.Keyboard.MustType(input.Tab)
				if !page.MustEval(`id => {
					const input = document.getElementById(id);
					const slider = input.nextElementSibling;
					const box = slider.getBoundingClientRect();
					const text = input.labels[0].querySelector('.toggle-label').getBoundingClientRect();
					return document.activeElement === input && getComputedStyle(slider).outlineStyle !== 'none' &&
						box.width >= 46 && box.height >= 24 && box.right < text.left && text.right <= innerWidth;
				}`, id).Bool() {
					t.Errorf("%s at %d px needs a full track, separate label and visible keyboard focus", id, width)
				}
				checkbox := page.MustElement("#" + id)
				before := checkbox.MustProperty("checked").Bool()
				page.Keyboard.MustType(input.Space)
				if checkbox.MustProperty("checked").Bool() == before {
					t.Errorf("Space did not toggle %s at %d px", id, width)
				}
				page.MustElement("#" + id + " + .slider").MustClick()
				if checkbox.MustProperty("checked").Bool() != before {
					t.Errorf("clicking the track did not restore %s at %d px", id, width)
				}
			}
		}
		page.MustElement("#attachment-knowledge").MustClick()
		page.MustElement(".knowledge-picker-item input").MustClick()
		page.MustElement("#btn-knowledge-confirm").MustClick()
		page.MustElement(".attachment-remove")
		page.MustElement("#attachment-knowledge").MustClick()
		page.MustWait(`() => {
			const rows = [...document.querySelectorAll('.knowledge-picker-item')];
			const sample = rows.find(row => row.querySelector('.knowledge-picker-name')?.textContent === 'sample.txt');
			const notes = rows.find(row => row.querySelector('.knowledge-picker-name')?.textContent === 'notes.md');
			return rows.length === 2 && sample?.getAttribute('aria-disabled') === 'true' &&
				sample.querySelector('input').disabled && sample.textContent.toLowerCase().includes('bereits') &&
				notes && !notes.querySelector('input').disabled;
		}`)
		page.MustElement(".knowledge-picker-item input[value=\"notes.md\"]").MustClick()
		page.MustElement("#btn-knowledge-confirm").MustClick()
		page.MustElement("#attachment-knowledge").MustClick()
		page.MustWait(`() => document.querySelector('.knowledge-picker-empty')?.textContent.includes('bereits')`)
		page.Keyboard.MustType(input.Escape)
		page.MustElement(".attachment-remove").MustClick()
		page.MustWait(`() => document.activeElement?.classList.contains('attachment-remove') && !document.querySelector('#attachment-char-counter').textContent.startsWith('0 ')`)
		page.MustElement(".attachment-remove").MustClick()
		page.MustWait(`() => document.activeElement.id === 'attachment-knowledge' && document.querySelector('#attachment-char-counter').textContent.startsWith('0 ')`)
	})
}
