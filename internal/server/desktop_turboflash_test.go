package server

import (
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"

	"aurago/internal/desktop"
)

func TestDesktopTurboFlashUSBGrant(t *testing.T) {
	s, readToken, writeToken := testDesktopPermissionServer(t)
	s.Cfg.VirtualDesktop.Enabled = true
	if s.desktopSerialPolicy(nil).USBBrowserEnabled {
		t.Fatal("browser USB must default off")
	}
	s.Cfg.VirtualDesktop.USBBrowserEnabled = true
	browser := httptest.NewRequest(http.MethodGet, "/api/desktop/bootstrap", nil)
	var bootstrap desktop.BootstrapPayload
	s.enrichDesktopBootstrap(&bootstrap)
	if !s.desktopSerialPolicy(browser).USBBrowserEnabled || !filterDesktopBootstrap(s, browser, bootstrap).USBBrowserEnabled {
		t.Fatal("administrator did not receive configured USB capability")
	}
	for _, token := range []string{readToken, writeToken} {
		request := browser.Clone(browser.Context())
		request.Header.Set("Authorization", "Bearer "+token)
		if s.desktopSerialPolicy(request).USBBrowserEnabled || filterDesktopBootstrap(s, request, bootstrap).USBBrowserEnabled {
			t.Fatal("browser USB capability leaked to a non-administrator")
		}
	}
	s.Cfg.VirtualDesktop.ReadOnly = true
	s.enrichDesktopBootstrap(&bootstrap)
	if s.desktopSerialPolicy(browser).USBBrowserEnabled || bootstrap.USBBrowserEnabled {
		t.Fatal("read-only desktop did not revoke the USB capability")
	}
}

func TestDesktopTurboFlashWorkspaceDeniesWebUSB(t *testing.T) {
	w := httptest.NewRecorder()
	w.Header().Set("Permissions-Policy", "serial=()")
	r := httptest.NewRequest(http.MethodGet, "/files/desktop/Apps/example/index.html", nil)
	setDesktopFileResponseHeaders(w, r)
	if fields := w.Header().Values("Permissions-Policy"); !slices.Contains(fields, "usb=()") || !slices.Contains(fields, "serial=()") {
		t.Fatalf("workspace hardware policy = %v", fields)
	}
}
