package server

import (
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"aurago/internal/wasbas/host"
)

const wasbasEmptyStore = `{"version":1,"data":{},"files":{}}`

// wasbasSaveServer is a server whose desktop workspace holds the project folder WasBas/p.
func wasbasSaveServer(t *testing.T) (*Server, string) {
	t.Helper()
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "WasBas", "p"), 0o755); err != nil {
		t.Fatal(err)
	}
	s := newWasBasTestServer(false)
	s.Cfg.VirtualDesktop.Enabled = true
	s.Cfg.VirtualDesktop.WorkspaceDir = dir
	return s, dir
}

func wasbasSaveURL(root string) string {
	return wasbasSavePath + "?root=" + url.QueryEscape(root)
}

// TestWasBasSaveRoute is the save route test of P4c section 12 (K1) plus the cheap security cases: the round
// trip with the file, its folder and their modes; bad roots; the body limit; strict decoding; version, key,
// name and quota; a missing project; the method, read-only and scope gates; a damaged file. A refused PUT
// leaves the saved file as it was.
func TestWasBasSaveRoute(t *testing.T) {
	s, dir := wasbasSaveServer(t)
	target := wasbasSaveURL("WasBas/p")
	if rr := serveWasBas(s, http.MethodGet, target, "", nil); rr.Code != http.StatusOK || rr.Body.String() != wasbasEmptyStore {
		t.Fatalf("GET before any save = %d %s, want 200 %s", rr.Code, rr.Body.String(), wasbasEmptyStore)
	}

	// Round trip. The value holds HTML characters and a rune above U+FFFF; the file name is in stored form.
	clef := string(rune(0x1D11E))
	put := `{"version":1,"data":{"best":"<b>9</b> ` + clef + `"},"files":{"notes.txt":"a\nb"}}`
	rr := serveWasBas(s, http.MethodPut, target, put, nil)
	if rr.Code != http.StatusNoContent || rr.Header().Get("Cache-Control") != "no-store" || rr.Header().Get("Content-Type") != "" || rr.Body.Len() != 0 {
		t.Fatalf("PUT = %d (Cache-Control %q, Content-Type %q) %q, want 204 no-store without a body", rr.Code, rr.Header().Get("Cache-Control"), rr.Header().Get("Content-Type"), rr.Body.String())
	}
	var got wasbasStoreBody
	decodeWasBasBody(t, serveWasBas(s, http.MethodGet, target, "", nil), &got)
	if got.Version != 1 || len(got.Data) != 1 || got.Data["best"] != "<b>9</b> "+clef || len(got.Files) != 1 || got.Files["notes.txt"] != "a\nb" {
		t.Fatalf("GET after PUT = %+v", got)
	}
	saved := filepath.Join(dir, "WasBas", "p", ".wasbas", "save", "store.json")
	before, err := os.ReadFile(saved)
	if err != nil {
		t.Fatal(err)
	}
	if entries, err := os.ReadDir(filepath.Dir(saved)); err != nil || len(entries) != 1 {
		t.Fatalf("the save folder holds %d entries (%v), want only store.json", len(entries), err)
	}
	if runtime.GOOS != "windows" {
		for path, want := range map[string]os.FileMode{saved: 0o600, filepath.Dir(saved): 0o700} {
			info, err := os.Stat(path)
			if err != nil {
				t.Fatal(err)
			}
			if info.Mode().Perm() != want {
				t.Fatalf("%s has mode %v, want %v", path, info.Mode().Perm(), want)
			}
		}
	}

	// The root is exactly WasBas/<name>, by the asset route's rule.
	for _, root := range []string{"", "WasBas", "WasBas/", "../p", "WasBas/..", "WasBas/p/x", "/WasBas/p", "Other/p", "WasBas/a" + "\x5c" + "..", "WasBas/p:x"} {
		wantWasBasError(t, serveWasBas(s, http.MethodGet, wasbasSaveURL(root), "", nil), http.StatusBadRequest, "bad_path")
	}
	wantWasBasError(t, serveWasBas(s, http.MethodPut, wasbasSaveURL("WasBas/.."), put, nil), http.StatusBadRequest, "bad_path")

	// The body: 8 MiB before decoding, then exactly one strict JSON object with string values.
	big := `{"version":1,"data":{"k":"` + strings.Repeat("v", wasbasSaveLimit) + `"},"files":{}}`
	wantWasBasError(t, serveWasBas(s, http.MethodPut, target, big, nil), http.StatusRequestEntityTooLarge, "too_large")
	for _, body := range []string{
		`{"version":1,"data":{},"files":{},"extra":1}`,
		`{"version":1,"data":{"k":1},"files":{}}`,
		`{"version":1,"data":{},"files":{}} {}`,
		`[]`,
	} {
		wantWasBasError(t, serveWasBas(s, http.MethodPut, target, body, nil), http.StatusBadRequest, "invalid_json")
	}

	// The store rule: version 1, data keys of 1 to 64 units, file names in stored form, the quota.
	over := `{"version":1,"data":{"k":"` + strings.Repeat("v", host.StoreMaxUnits) + `"},"files":{}}`
	for _, body := range []string{
		`{"version":2,"data":{},"files":{}}`,
		`{"data":{},"files":{}}`,
		`{"version":1,"data":{"":"v"},"files":{}}`,
		`{"version":1,"data":{"` + strings.Repeat("k", 65) + `":"v"},"files":{}}`,
		`{"version":1,"data":{},"files":{"../x":""}}`,
		`{"version":1,"data":{},"files":{"Notes.txt":""}}`,
		over,
	} {
		wantWasBasError(t, serveWasBas(s, http.MethodPut, target, body, nil), http.StatusBadRequest, "invalid_store")
	}
	if after, err := os.ReadFile(saved); err != nil || string(after) != string(before) {
		t.Fatalf("a refused PUT changed the saved file (%v)", err)
	}

	// The route never creates a project folder.
	wantWasBasError(t, serveWasBas(s, http.MethodPut, wasbasSaveURL("WasBas/q"), put, nil), http.StatusNotFound, "not_found")
	if _, err := os.Stat(filepath.Join(dir, "WasBas", "q")); !os.IsNotExist(err) {
		t.Fatalf("a PUT created the missing project folder (%v)", err)
	}

	// Gates: the method, a read-only desktop.
	rr = serveWasBas(s, http.MethodPost, target, put, nil)
	wantWasBasError(t, rr, http.StatusMethodNotAllowed, "method_not_allowed")
	if allow := rr.Header().Get("Allow"); allow != "GET, PUT" {
		t.Fatalf("Allow = %q, want GET, PUT", allow)
	}
	s.Cfg.VirtualDesktop.ReadOnly = true
	if rr := serveWasBas(s, http.MethodPut, target, put, nil); rr.Code != http.StatusForbidden || !strings.Contains(rr.Body.String(), "desktop_readonly") {
		t.Fatalf("PUT on a read-only desktop = %d %s, want 403 desktop_readonly", rr.Code, rr.Body.String())
	}
	if rr := serveWasBas(s, http.MethodGet, target, "", nil); rr.Code != http.StatusOK {
		t.Fatalf("GET on a read-only desktop = %d, want 200", rr.Code)
	}
	s.Cfg.VirtualDesktop.ReadOnly = false

	// A damaged file is reported without its content; a desktop that is off has no store.
	if err := os.WriteFile(saved, []byte(`{"version":1,"data":{"secret":"x"},"files":{},"extra":1}`), 0o600); err != nil {
		t.Fatal(err)
	}
	rr = serveWasBas(s, http.MethodGet, target, "", nil)
	wantWasBasError(t, rr, http.StatusConflict, "invalid_store")
	if strings.Contains(rr.Body.String(), "secret") {
		t.Fatalf("the 409 answer leaks store content: %s", rr.Body.String())
	}
	s.Cfg.VirtualDesktop.Enabled = false
	wantWasBasError(t, serveWasBas(s, http.MethodGet, target, "", nil), http.StatusNotFound, "not_found")

	// Tokens: PUT needs desktop:write (handler and bearer middleware), GET desktop:read. This server has no
	// desktop, so a request that passes the gate ends at 404.
	ts, readToken, writeToken := testDesktopPermissionServer(t)
	if rr := serveWasBas(ts, http.MethodPut, target, put, wasbasBearer(readToken)); rr.Code != http.StatusForbidden || !strings.Contains(rr.Body.String(), "desktop_scope_required") {
		t.Fatalf("desktop:read token PUT = %d %s, want 403 desktop_scope_required", rr.Code, rr.Body.String())
	}
	wantWasBasError(t, serveWasBas(ts, http.MethodPut, target, put, wasbasBearer(writeToken)), http.StatusNotFound, "not_found")
	wantWasBasError(t, serveWasBas(ts, http.MethodGet, target, "", wasbasBearer(readToken)), http.StatusNotFound, "not_found")
	if !validRouteBearer(ts, writeToken, wasbasSavePath, http.MethodPut) || validRouteBearer(ts, readToken, wasbasSavePath, http.MethodPut) {
		t.Fatal("the bearer middleware must ask for desktop:write on PUT /api/wasbas/save")
	}
}

// TestWasBasSaveRefusesLinkedFolders: a .wasbas folder that is a symbolic link is neither read nor written
// through, here one that points outside the workspace.
func TestWasBasSaveRefusesLinkedFolders(t *testing.T) {
	s, dir := wasbasSaveServer(t)
	outside := t.TempDir()
	if err := os.Symlink(outside, filepath.Join(dir, "WasBas", "p", ".wasbas")); err != nil {
		t.Skipf("cannot create a symbolic link here: %v", err)
	}
	if err := os.MkdirAll(filepath.Join(outside, "save"), 0o700); err != nil {
		t.Fatal(err)
	}
	secret := []byte(`{"version":1,"data":{"secret":"x"},"files":{}}`)
	if err := os.WriteFile(filepath.Join(outside, "save", "store.json"), secret, 0o600); err != nil {
		t.Fatal(err)
	}
	target := wasbasSaveURL("WasBas/p")
	if rr := serveWasBas(s, http.MethodGet, target, "", nil); rr.Code != http.StatusOK || rr.Body.String() != wasbasEmptyStore {
		t.Fatalf("GET through a linked folder = %d %s, want the empty store", rr.Code, rr.Body.String())
	}
	wantWasBasError(t, serveWasBas(s, http.MethodPut, target, `{"version":1,"data":{"k":"v"},"files":{}}`, nil), http.StatusNotFound, "not_found")
	if got, err := os.ReadFile(filepath.Join(outside, "save", "store.json")); err != nil || string(got) != string(secret) {
		t.Fatalf("the PUT wrote through the link (%v): %s", err, got)
	}
}
