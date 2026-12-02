package ui

import (
	"strings"
	"testing"

	"aurago/internal/desktop"
)

func TestDesktopUnkernelRegistration(t *testing.T) {
	var app *desktop.AppManifest
	for _, candidate := range desktop.BuiltinApps() {
		if candidate.ID == "unkernel" {
			found := candidate
			app = &found
		}
	}
	if app == nil || app.Name != "Linux (unkernel)" || app.Category != "dev" || app.Entry != "builtin://unkernel" || strings.Join(app.Requires, ",") != "unkernel" {
		t.Fatalf("manifest = %+v", app)
	}
	svg, err := Content.ReadFile(strings.TrimPrefix(app.Metadata["logo_path"], "/"))
	if err != nil {
		t.Fatalf("the unkernel logo is not in ui/: %v", err)
	}
	if text := string(svg); !strings.HasPrefix(text, "<svg ") || strings.Contains(text, "href") || strings.Contains(text, "<script") {
		t.Fatalf("the unkernel logo must be a self-contained SVG: %.120s", text)
	}

	loader := rawDesktopAssetText(t, "js/desktop/core/module-loader.js")
	if !strings.Contains(loader, "unkernel: { styles: appStyles('/css/desktop-app-unkernel.css'), scripts: ['/js/desktop/apps/unkernel.js'] },") {
		t.Fatal("module loader does not register the unkernel assets")
	}
	script := rawDesktopAssetText(t, "js/desktop/apps/unkernel.js")
	for _, marker := range []string{
		"const FRAME_URL = '/unkernel/?worker=1';",
		"const TAB_URL = '/unkernel/';",
		"const STATUS_URL = '/api/unkernel/status';",
		"const FRAME_ALLOW = 'display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth';",
		"const DISK_LOCK = 'kwdisk:kwdata-v1';",
		"const WISP_RESET_KEY = 'aurago.unkernel.wisp_reset_v1';",
		"const NET_OFF_KEY = 'aurago.unkernel.net_off_v1';",
		"if (net.network) dropSavedNoNetwork(); else rememberNoNetwork();",
		"frame.src = pageUrl(FRAME_URL, net.network);",
		"const tab = window.open('about:blank', '_blank');",
		"tab.location.replace(pageUrl(TAB_URL, net.network));",
		"try { tab.opener = null; }",
		"window.UnkernelApp = { render, dispose };",
	} {
		if !strings.Contains(script, marker) {
			t.Errorf("unkernel.js lacks %q", marker)
		}
	}
	if strings.Contains(script, "?worker=1&net=0") || strings.Contains(script, "'/unkernel/?net=0'") {
		t.Error("unkernel.js still hard-codes net=0 (Stage 1)")
	}
	if wait, enable := strings.Index(script, "await Promise.all([diskInUse(), networkState()]);"), strings.LastIndex(script, "tabButton.disabled = false;"); wait < 0 || enable < wait {
		t.Error("unkernel.js enables the tab button before the network gate answered")
	}
	// The page needs its origin (service worker, OPFS, Web Locks): the frame must never be sandboxed.
	if strings.Contains(strings.ToLower(script), "sandbox") {
		t.Error("unkernel.js mentions sandbox")
	}

	foundation := rawDesktopAssetText(t, "js/desktop/core/desktop-foundation.js")
	routing := rawDesktopAssetText(t, "js/desktop/core/menus-and-routing.js")
	shell := rawDesktopAssetText(t, "js/desktop/core/window-shell-runtime.js")
	session := rawDesktopAssetText(t, "js/desktop/core/session-runtime.js")
	bundle := rawDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	markers := []struct{ name, source, marker string }{
		{"foundation", foundation, "unkernel: 'UnkernelApp',"},
		{"routing", routing, "if (appId === 'unkernel') {"},
		{"routing", routing, "window.UnkernelApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, t }))"},
		{"size", shell, "unkernel: { width: 1180, height: 760 },"},
		{"min size", shell, "if (appId === 'unkernel') return { width: 640, height: 480 };"},
		{"session", session, "'startrader', 'unkernel'"},
	}
	for _, m := range markers {
		if !strings.Contains(m.source, m.marker) {
			t.Errorf("%s lacks %q", m.name, m.marker)
		}
		if !strings.Contains(bundle, m.marker) {
			t.Errorf("bundle lacks %s marker %q (run npm run build:ui)", m.name, m.marker)
		}
	}
}
