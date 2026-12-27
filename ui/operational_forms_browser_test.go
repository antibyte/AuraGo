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
)

func operationalFixture(t *testing.T, browser *rod.Browser, route, template, section string, replies map[string]string) *rod.Page {
	t.Helper()
	words := map[string]string{}
	for _, locale := range []string{"common", section} {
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
		case strings.HasPrefix(r.URL.Path, "/api/"):
			w.Header().Set("Content-Type", "application/json")
			if r.Method != http.MethodGet {
				http.Error(w, "read-only fixture", http.StatusMethodNotAllowed)
				return
			}
			body := replies[r.URL.Path]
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
	t.Run("filtered sheets and final attachment focus", func(t *testing.T) {
		page := operationalFixture(t, browser, "/cheatsheets", "cheatsheets.html", "cheatsheets", map[string]string{
			"/api/cheatsheets":          `[{"id":"1","name":"Example","content":"Text","created_by":"user"}]`,
			"/api/knowledge":            `[{"name":"sample.txt","extension":"txt","size":4}]`,
			"/api/knowledge/sample.txt": "Test",
		})
		page.MustWait(`() => document.querySelector('#sheets-count-user').textContent === '1'`)
		page.MustElement("#cheatsheets-search").MustInput("missing")
		page.MustWait(`() => document.querySelector('#sheets-count-user').textContent === '0 / 1' && document.querySelector('#sheets-empty-user h3').textContent.includes('missing')`)
		page.MustElement("#sheets-empty-user [data-clear-search]").MustClick()
		page.MustElement("#btn-create").MustClick()
		page.MustElement("#attachment-knowledge").MustClick()
		page.MustElement(".knowledge-picker-item input").MustClick()
		page.MustElement("#btn-knowledge-confirm").MustClick()
		page.MustElement(".attachment-remove")
		page.MustElement("#attachment-knowledge").MustClick()
		page.MustWait(`() => document.querySelector('.knowledge-picker-empty')?.textContent.includes('bereits')`)
		page.Keyboard.MustType(input.Escape)
		page.MustElement(".attachment-remove").MustClick()
		page.MustWait(`() => document.activeElement.id === 'attachment-knowledge' && document.querySelector('#attachment-char-counter').textContent.startsWith('0 ')`)
	})
}
