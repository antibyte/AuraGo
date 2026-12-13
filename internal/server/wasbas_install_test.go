package server

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/desktop"
	"aurago/internal/wasbas/service"
)

func wasbasInstallServer(t *testing.T) *Server {
	t.Helper()
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Cfg.Auth.Enabled = false
	s.Logger = slog.Default()
	return s
}

func TestWasBasInstall(t *testing.T) {
	s := wasbasInstallServer(t)
	mux := http.NewServeMux()
	registerWasBasRoutes(mux, s)
	send := func(route, body string) *httptest.ResponseRecorder {
		request := httptest.NewRequest(http.MethodPost, "/api/wasbas/"+route, strings.NewReader(body))
		request.Header.Set("Origin", "http://example.com")
		rr := httptest.NewRecorder()
		mux.ServeHTTP(rr, request)
		return rr
	}
	post := func(path string, data any, want int) map[string]any {
		t.Helper()
		b, err := json.Marshal(data)
		if err != nil {
			t.Fatal(err)
		}
		rr := send(path, string(b))
		if rr.Code != want {
			t.Fatalf("%s: got %d, want %d: %.300s", path, rr.Code, want, rr.Body.String())
		}
		result := map[string]any{}
		if err := json.Unmarshal(rr.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	req := wasbasInstallRequest{Name: "Rechner", Files: []service.File{{Path: "src/main.bas", Text: "SaveData \"key\", \"xyz\"\n' PRIVATE SOURCE"}}}
	if rr := serveWasBas(s, "POST", "/api/wasbas/install", "{}", nil); rr.Code != 403 {
		t.Errorf("missing origin: %d", rr.Code)
	}
	s.Cfg.VirtualDesktop.ReadOnly = true
	post("install", req, 403)
	s.Cfg.VirtualDesktop.ReadOnly = false
	s.Cfg.VirtualDesktop.AllowGeneratedApps = false
	post("install", req, 403)
	s.Cfg.VirtualDesktop.AllowGeneratedApps = true
	post("install", map[string]any{"name": "test", "wasm_b64": "no"}, 400)
	post("install", wasbasInstallRequest{Name: "../test", Files: req.Files}, 400)
	post("install", wasbasInstallRequest{Name: "WasBas", Files: req.Files}, 409)
	post("install", wasbasInstallRequest{Name: "Name", Files: req.Files, Assets: map[string][]byte{"assets/../escape": []byte{0}}}, 400)
	fail := post("install", wasbasInstallRequest{Name: "Name", Files: []service.File{{Path: "main.bas", Text: "Dim ="}}}, 200)
	if fail["diagnostics"] == nil {
		t.Fatal("broken program installed")
	}
	review := post("install", req, 200)
	if review["approval"] == nil || review["id"] != nil || review["update"] != false {
		t.Fatalf("missing review: %v", review)
	}
	req.Approval = review["approval"].(string)
	req.Assets = map[string][]byte{"assets/test.txt": []byte("example")}
	review = post("install", req, 200)
	if review["approval"] == nil || review["approval"] == req.Approval {
		t.Fatal("reused approval after changing asset")
	}
	req.Approval = review["approval"].(string)
	result := post("install", req, 200)
	id, ok := result["id"].(string)
	if !ok || result["shortcut"] != true {
		t.Fatalf("install: %v", result)
	}
	dir := s.Cfg.VirtualDesktop.WorkspaceDir
	packageFile := filepath.Join(dir, "Apps", id, "program.json")
	data, err := os.ReadFile(packageFile)
	if err != nil || strings.Contains(string(data), "PRIVATE SOURCE") || strings.Contains(string(data), "debug_map") {
		t.Fatalf("invalid installed program: %v", err)
	}
	launch := func() map[string]any { return post("launch", map[string]string{"id": id}, 200) }
	pkg := launch()
	if pkg["backend"] != nil || pkg["client"] == nil || pkg["root"] != "WasBasData/"+id {
		t.Fatal("invalid launch response")
	}
	open := map[string]any{"app": id, "revision": pkg["revision"]}
	open["tools"] = []string{"test"}
	post("host/open", open, 400)
	delete(open, "tools")
	session := post("host/open", open, 200)
	job := func(op string, args ...string) map[string]any {
		t.Helper()
		return post("host/call", map[string]any{"token": session["token"], "op": op, "args": args}, 200)
	}
	if r := job("file_read", "assets/test.txt"); r["value"] != "example" {
		t.Fatalf("asset: %v", r)
	}
	if r := job("file_write", "test.txt", "state"); r["error"] != nil {
		t.Fatalf("write: %v", r)
	}
	for _, query := range [][]string{
		{"db_open", "shop"},
		{"db_create_table", "shop", "items", `{"code":"TEXT PRIMARY KEY"}`},
		{"db_insert", "shop", "items", `{"code":"p37"}`},
	} {
		if r := job(query[0], query[1:]...); r["error"] != nil {
			t.Fatalf("%s: %v", query[0], r)
		}
	}
	closeSession := func() {
		rr := send("host/close", `{"token":"`+session["token"].(string)+`"}`)
		if rr.Code != 200 {
			t.Fatal(rr.Code)
		}
	}
	closeSession()
	req.Files[0].Text = "Print \"v2\""
	req.Approval = ""
	update := post("install", req, 200)
	if update["update"] != true || launch()["revision"] != pkg["revision"] {
		t.Fatal("silent update")
	}
	req.Approval = update["approval"].(string)
	if post("install", req, 200)["id"] != id {
		t.Fatal("update changed ID")
	}
	post("host/open", open, 403)
	open["revision"] = launch()["revision"]
	session = post("host/open", open, 200)
	if r := job("file_read", "test.txt"); r["value"] != "state" {
		t.Fatalf("lost state on update: %v", r)
	}
	if r := job("db_select", "shop", "items", "{}"); r["value"] != `[{"code":"p37"}]` {
		t.Fatalf("lost database on update: %v", r)
	}
	closeSession()
	if err := s.DesktopService.InstallApp(t.Context(), desktop.AppManifest{ID: id, Name: "Override", Entry: "index.html"}, map[string]string{"index.html": "test"}, desktop.SourceUser); err == nil {
		t.Fatal("overwritten by generic installer")
	}
	if err := os.WriteFile(packageFile, []byte("{}"), 0600); err != nil {
		t.Fatal(err)
	}
	post("launch", map[string]string{"id": id}, 403)
	post("host/open", open, 403)
	if err := s.DesktopService.DeleteApp(t.Context(), id, desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	post("launch", map[string]string{"id": id}, 403)
	if _, err := os.Stat(filepath.Join(dir, "WasBasData", id, "data", "test.txt")); err != nil {
		t.Fatal("uninstall removed user files")
	}
}
