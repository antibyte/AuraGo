package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"testing"
	"time"

	"aurago/internal/desktop"
	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
)

func TestDesktopWidgetDrawerFocusBrowser(t *testing.T) {
	widgets := make([]map[string]interface{}, 12)
	for index := range widgets {
		widgets[index] = map[string]interface{}{
			"id":      fmt.Sprintf("drawer-test-%d", index),
			"name":    fmt.Sprintf("Widget %d", index+1),
			"builtin": index%2 == 0,
			"visible": index%3 == 0,
		}
	}
	var widgetsMu sync.Mutex
	bootstrap := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		widgetsMu.Lock()
		allWidgets := make([]map[string]interface{}, len(widgets))
		for index, widget := range widgets {
			copy := make(map[string]interface{}, len(widget))
			for key, value := range widget {
				copy[key] = value
			}
			allWidgets[index] = copy
		}
		widgetsMu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"enabled": true, "builtin_apps": desktop.BuiltinApps(), "installed_apps": []interface{}{},
			"widgets": []interface{}{}, "all_widgets": allWidgets, "shortcuts": []interface{}{},
			"desktop_files": []interface{}{}, "workspace": map[string]interface{}{"readonly": false},
			"settings": desktop.DesktopSettingDefaults(),
		})
	})
	updateWidget := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var update struct {
			Visible bool `json:"visible"`
		}
		if r.Method != http.MethodPatch || json.NewDecoder(r.Body).Decode(&update) != nil {
			http.Error(w, "invalid widget update", http.StatusBadRequest)
			return
		}
		widgetsMu.Lock()
		defer widgetsMu.Unlock()
		for _, widget := range widgets {
			if widget["id"] == r.URL.Query().Get("id") {
				widget["visible"] = update.Visible
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
				return
			}
		}
		http.Error(w, "widget not found", http.StatusNotFound)
	})
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/bootstrap": bootstrap,
		"/api/desktop/widgets":   updateWidget,
	}).Timeout(time.Minute)
	page.MustSetViewport(390, 844, 1, false)
	page.MustEval(`() => {
		window.widgetDrawerForeignEscapeActions = 0;
		const countEscape = event => { if (event.key === 'Escape') window.widgetDrawerForeignEscapeActions++; };
		window.addEventListener('keydown', countEscape, true);
		document.addEventListener('keydown', countEscape);
	}`)
	if !page.MustEval(`() => {
		const drawer = document.getElementById('vd-widget-drawer');
		return drawer.getAttribute('aria-hidden') === 'true' && drawer.getAttribute('aria-modal') === 'false'
			&& drawer.inert && !drawer.classList.contains('open') && !document.getElementById('main-content').inert;
	}`).Bool() {
		t.Fatal("closed widget drawer was not initially hidden and inert")
	}
	page.MustElement("#vd-taskbar-more").MustClick()
	waitForJSBool(t, page, `() => document.getElementById('vd-taskbar-overflow').dataset.open === 'true'`)
	page.MustElement("#vd-widget-drawer-btn").MustClick()
	waitForJSBool(t, page, `() => {
		const drawer = document.getElementById('vd-widget-drawer');
		return drawer.classList.contains('open') && drawer.getAttribute('aria-hidden') === 'false'
			&& drawer.getAttribute('aria-modal') === 'true' && !drawer.inert
			&& document.getElementById('main-content').inert
			&& document.activeElement === document.getElementById('vd-widget-drawer-close')
			&& drawer.querySelectorAll('.vd-widget-drawer-card-btn').length === 12;
	}`)
	page.Keyboard.MustType(input.Tab).MustType(input.Tab)
	if !page.MustEval(`() => {
		const drawer = document.getElementById('vd-widget-drawer');
		const active = document.activeElement;
		return drawer.contains(active) && active.id !== 'vd-widget-drawer-close'
			&& active.getClientRects().length > 0 && !document.getElementById('main-content').contains(active);
	}`).Bool() {
		t.Fatal("Tab from the opener must move focus into the visible widget drawer")
	}
	page.MustElement(`button[data-widget-id="drawer-test-1"]`).MustClick()
	waitForJSBool(t, page, `() => {
		const drawer = document.getElementById('vd-widget-drawer');
		const action = drawer.querySelector('button[data-widget-id="drawer-test-1"]');
		return action?.dataset.widgetAction === 'hide' && document.activeElement === action;
	}`)
	clickWidgetDrawerClose(t, page)
	waitForJSBool(t, page, `() => {
		const drawer = document.getElementById('vd-widget-drawer');
		return !drawer.classList.contains('open') && drawer.getAttribute('aria-hidden') === 'true'
			&& drawer.getAttribute('aria-modal') === 'false' && drawer.inert
			&& !document.getElementById('main-content').inert
			&& document.activeElement === document.getElementById('vd-widget-drawer-btn');
	}`)
	page.MustElement("#vd-widget-drawer-btn").MustClick()
	page.MustEval(`() => {
		const actions = [...document.querySelectorAll('#vd-widget-drawer button')];
		actions.at(-1).focus();
	}`)
	page.Keyboard.MustType(input.Tab)
	waitForJSBool(t, page, `() => document.activeElement === document.getElementById('vd-widget-drawer-close')`)
	dispatchDesktopEscapeRepeat(t, page)
	waitForJSBool(t, page, `() => {
		const drawer = document.getElementById('vd-widget-drawer');
		return !drawer.classList.contains('open') && drawer.inert
			&& drawer.getAttribute('aria-modal') === 'false'
			&& !document.getElementById('main-content').inert
			&& document.activeElement === document.getElementById('vd-widget-drawer-btn')
			&& window.widgetDrawerForeignEscapeActions === 0;
	}`)
	page.MustElement("#vd-widget-drawer-btn").MustClick()
	page.MustEval(`() => document.getElementById('vd-widget-drawer-backdrop').click()`)
	waitForJSBool(t, page, `() => {
		const drawer = document.getElementById('vd-widget-drawer');
		return !drawer.classList.contains('open') && drawer.inert
			&& !document.getElementById('main-content').inert
			&& document.activeElement === document.getElementById('vd-widget-drawer-btn');
	}`)
	page.MustElement("#vd-widget-drawer-btn").MustClick()
	waitForJSBool(t, page, `() => document.getElementById('vd-widget-drawer').classList.contains('open')`)
	page.MustEval(`() => { auditTest.state.bootstrap.settings['desktop.mobile_experience'] = 'enabled'; }`)
	page.MustSetViewport(768, 1024, 1, false)
	waitForJSBool(t, page, `() => document.getElementById('vd-widget-drawer-btn').getClientRects().length === 0
		&& document.getElementById('vd-start-button').getClientRects().length > 0`)
	clickWidgetDrawerClose(t, page)
	waitForJSBool(t, page, `() => !document.getElementById('vd-widget-drawer').classList.contains('open')
		&& document.getElementById('vd-widget-drawer').inert
		&& document.activeElement === document.getElementById('vd-start-button')`)
	page.MustEval(`() => { auditTest.state.bootstrap.settings['desktop.mobile_experience'] = 'disabled'; }`)
	page.MustSetViewport(390, 844, 1, false)
	waitForJSBool(t, page, `() => document.getElementById('vd-taskbar-more').getClientRects().length > 0
		&& document.getElementById('vd-taskbar-overflow').dataset.open === 'false'`)
	page.MustEval(`() => document.querySelector('.skip-link').focus()`)
	page.Keyboard.MustType(input.Tab)
	if !page.MustEval(`() => {
		const drawer = document.getElementById('vd-widget-drawer');
		const active = document.activeElement;
		const rect = active.getBoundingClientRect();
		return !drawer.contains(active) && active.getClientRects().length > 0
			&& rect.left >= -1 && rect.right <= innerWidth + 1
			&& rect.top >= -1 && rect.bottom <= innerHeight + 1;
	}`).Bool() {
		t.Fatal("Tab after the skip link entered a hidden drawer or focused an unreachable control")
	}
	if errors := page.MustEval(`() => fixtureErrors.join('\n')`).Str(); errors != "" {
		t.Fatalf("page errors: %s", errors)
	}
}

// clickWidgetDrawerClose closes the drawer with the real pointer once it has slid in: until then its close button lies
// outside the viewport, and a click there fails.
func clickWidgetDrawerClose(t *testing.T, page *rod.Page) {
	t.Helper()
	waitForJSBool(t, page, `() => {
		const drawer = document.getElementById('vd-widget-drawer');
		const rect = document.getElementById('vd-widget-drawer-close').getBoundingClientRect();
		return drawer.classList.contains('open') && drawer.getAnimations().length === 0
			&& rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth;
	}`)
	page.MustElement("#vd-widget-drawer-close").MustClick()
}
