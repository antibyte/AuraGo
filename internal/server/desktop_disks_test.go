package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"aurago/internal/config"
)

func TestDesktopDiskManagementAuthorization(t *testing.T) {
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled = true
	cfg.Server.Host = "127.0.0.1"
	s := &Server{Cfg: cfg}
	check := func(method, path, peer, origin string, status int, body string) {
		t.Helper()
		r := httptest.NewRequest(method, "http://127.0.0.1"+path, strings.NewReader("{}"))
		r.RemoteAddr = peer
		r.Header.Set("Origin", origin)
		w := httptest.NewRecorder()
		s.handleDesktopDisks(w, r)
		if w.Code != status || !strings.Contains(w.Body.String(), body) {
			t.Fatalf("%s %s: %d %q", method, path, w.Code, w.Body)
		}
	}
	const loopback = "127.0.0.1:1234"
	check(http.MethodGet, desktopDiskRoute, "192.0.2.41:1234", "", http.StatusForbidden, "disk_protected")
	check(http.MethodGet, desktopDiskRoute, loopback, "", http.StatusOK, "disk_disabled")
	check(http.MethodPost, desktopDiskRoute+"/mounts", loopback, "http://other.example", http.StatusForbidden, "disk_protected")
	check(http.MethodPost, desktopDiskRoute+"/mounts", loopback, "", http.StatusForbidden, "disk_protected")
	cfg.VirtualDesktop.ReadOnly = true
	check(http.MethodPost, desktopDiskRoute+"/mounts", loopback, "http://127.0.0.1", http.StatusForbidden, "desktop_readonly")
}

func TestDesktopDiskFileLease(t *testing.T) {
	var l desktopDiskMountUse
	release, ok := l.acquire("mount", false)
	if !ok {
		t.Fatal("no access to idle mount")
	}
	if _, ok := l.acquire("mount", true); ok {
		t.Fatal("unmount admitted while reading")
	}
	release()
	releaseUnmount, ok := l.acquire("mount", true)
	if !ok {
		t.Fatal("no exclusive access after reader closed")
	}
	if _, ok := l.acquire("mount", false); ok {
		t.Fatal("reader admitted during unmount")
	}
	releaseUnmount()
}
