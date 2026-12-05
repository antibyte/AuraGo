package server

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/wasbas/service"
)

func newWasBasTestServer(authEnabled bool) *Server {
	cfg := &config.Config{}
	if authEnabled {
		cfg.Auth.Enabled = true
		cfg.Auth.SessionSecret = "wasbas-test-secret"
	}
	return &Server{Cfg: cfg, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
}

// serveWasBas sends one request through a mux that holds only the WasBas routes.
func serveWasBas(s *Server, method, target, body string, header map[string]string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	registerWasBasRoutes(mux, s)
	var reader io.Reader
	if body != "" {
		reader = strings.NewReader(body)
	}
	req := httptest.NewRequest(method, target, reader)
	for k, v := range header {
		req.Header.Set(k, v)
	}
	rr := httptest.NewRecorder()
	mux.ServeHTTP(rr, req)
	return rr
}

func wasbasBearer(token string) map[string]string {
	return map[string]string{"Authorization": "Bearer " + token}
}

// wasbasProjectBody is a check or build body with the single file main.bas plus extra fields.
func wasbasProjectBody(t *testing.T, src string, extra map[string]string) string {
	t.Helper()
	req := map[string]any{"files": []service.File{{Path: "main.bas", Text: src}}}
	for k, v := range extra {
		req[k] = v
	}
	data, err := json.Marshal(req)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func decodeWasBasBody(t *testing.T, rr *httptest.ResponseRecorder, v any) {
	t.Helper()
	if got := rr.Header().Get("Content-Type"); got != "application/json; charset=utf-8" {
		t.Fatalf("Content-Type = %q, body = %s", got, rr.Body.String())
	}
	if err := json.Unmarshal(rr.Body.Bytes(), v); err != nil {
		t.Fatalf("answer is not JSON: %v\n%s", err, rr.Body.String())
	}
}

func wantWasBasError(t *testing.T, rr *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	if rr.Code != status {
		t.Fatalf("status = %d, want %d; body = %.300s", rr.Code, status, rr.Body.String())
	}
	var body struct {
		Error string `json:"error"`
	}
	decodeWasBasBody(t, rr, &body)
	if body.Error != code {
		t.Fatalf("error = %q, want %q; body = %.300s", body.Error, code, rr.Body.String())
	}
}

func TestWasBasCheckReportsDiagnosticsAndIndex(t *testing.T) {
	s := newWasBasTestServer(false)
	rr := serveWasBas(s, http.MethodPost, wasbasCheckPath, wasbasProjectBody(t, "Dim a As Integer\na = 1\nPrint b\n", nil), nil)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rr.Code, rr.Body.String())
	}
	if got := rr.Header().Get("Cache-Control"); got != "no-store" {
		t.Fatalf("Cache-Control = %q, want no-store", got)
	}
	var resp service.CheckResponse
	decodeWasBasBody(t, rr, &resp)
	if resp.Entry != "main.bas" {
		t.Fatalf("entry = %q, want main.bas", resp.Entry)
	}
	found := false
	for _, d := range resp.Diagnostics {
		if d.Code == "WB2001" && d.File == "main.bas" && d.Range.Start.Line == 3 && d.Range.Start.Col == 7 {
			found = true
		}
	}
	if !found {
		t.Fatalf("diagnostics lack WB2001 at main.bas:3:7: %s", rr.Body.String())
	}
	if resp.Index == nil {
		t.Fatalf("index is null although sema finished: %s", rr.Body.String())
	}
	declared := false
	for _, d := range resp.Index.Decls {
		if strings.EqualFold(d.Name, "a") {
			declared = true
		}
	}
	if !declared {
		t.Fatalf("index lacks the declaration of a: %s", rr.Body.String())
	}

	clean := serveWasBas(s, http.MethodPost, wasbasCheckPath, wasbasProjectBody(t, "Print 1\n", nil), nil)
	if clean.Code != http.StatusOK || !strings.Contains(clean.Body.String(), `"diagnostics":[]`) {
		t.Fatalf("a clean program must answer an empty diagnostics array: %d %s", clean.Code, clean.Body.String())
	}
}

func TestWasBasBuildReturnsAValidModule(t *testing.T) {
	s := newWasBasTestServer(false)
	rr := serveWasBas(s, http.MethodPost, wasbasBuildPath, wasbasProjectBody(t, "Print \"Hi\"\n", nil), nil)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rr.Code, rr.Body.String())
	}
	var resp service.BuildResponse
	decodeWasBasBody(t, rr, &resp)
	if !resp.OK || resp.Profile != "ide" || resp.Entry != "main.bas" {
		t.Fatalf("build: ok %v, profile %q, entry %q, diagnostics %+v", resp.OK, resp.Profile, resp.Entry, resp.Diagnostics)
	}
	wasm, err := base64.StdEncoding.DecodeString(resp.WasmB64)
	if err != nil {
		t.Fatalf("wasm_b64 is not base64: %v", err)
	}
	if !bytes.HasPrefix(wasm, []byte("\x00asm")) {
		t.Fatalf("the module does not start with the wasm magic: % x", wasm[:min(8, len(wasm))])
	}
	if len(resp.DebugMap) == 0 || string(resp.DebugMap) == "null" {
		t.Fatalf("debug_map missing for a good build: %s", resp.DebugMap)
	}
	if resp.Sizes.Total <= 0 {
		t.Fatalf("sizes.total = %d, want > 0", resp.Sizes.Total)
	}

	var release service.BuildResponse
	decodeWasBasBody(t, serveWasBas(s, http.MethodPost, wasbasBuildPath, wasbasProjectBody(t, "Print \"Hi\"\n", map[string]string{"profile": "release"}), nil), &release)
	if !release.OK || release.Profile != "release" {
		t.Fatalf("release build: ok %v, profile %q", release.OK, release.Profile)
	}

	var broken service.BuildResponse
	decodeWasBasBody(t, serveWasBas(s, http.MethodPost, wasbasBuildPath, wasbasProjectBody(t, "Print b\n", nil), nil), &broken)
	if broken.OK || broken.WasmB64 != "" || len(broken.Diagnostics) == 0 {
		t.Fatalf("a program with an error must not build: ok %v, %d wasm chars, %d diagnostics", broken.OK, len(broken.WasmB64), len(broken.Diagnostics))
	}
}

func TestWasBasFormatCanonicalizesKeywords(t *testing.T) {
	s := newWasBasTestServer(false)
	src := "Dim x As Integer\nIf x = 1 Then\n    Print x\nend if\n"
	body, err := json.Marshal(map[string]string{"path": "main.bas", "text": src})
	if err != nil {
		t.Fatal(err)
	}
	rr := serveWasBas(s, http.MethodPost, wasbasFormatPath, string(body), nil)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rr.Code, rr.Body.String())
	}
	var resp service.FormatResponse
	decodeWasBasBody(t, rr, &resp)
	want := "Dim x As Integer\nIf x = 1 Then\n    Print x\nEnd If\n"
	if !resp.OK || !resp.Changed || resp.Text != want {
		t.Fatalf("format: ok %v, changed %v, text %q, want %q", resp.OK, resp.Changed, resp.Text, want)
	}

	// Syntax errors: the formatter refuses and hands the input back; the path defaults to main.bas.
	brokenSrc := "If x Then\nPrint x\n"
	body, err = json.Marshal(map[string]string{"text": brokenSrc})
	if err != nil {
		t.Fatal(err)
	}
	var refused service.FormatResponse
	decodeWasBasBody(t, serveWasBas(s, http.MethodPost, wasbasFormatPath, string(body), nil), &refused)
	if refused.OK || refused.Changed || refused.Text != brokenSrc || len(refused.Diagnostics) == 0 || refused.Diagnostics[0].File != "main.bas" {
		t.Fatalf("format of a broken file: ok %v, changed %v, text %q, diagnostics %+v", refused.OK, refused.Changed, refused.Text, refused.Diagnostics)
	}
}

func TestWasBasComputeRoutesRejectBadRequests(t *testing.T) {
	s := newWasBasTestServer(false)
	const tooMuchSource = 2<<20 + 1 // one byte over project.MaxSourceBytes
	many := make([]service.File, wasbasMaxRequestFiles+1)
	for i := range many {
		many[i] = service.File{Path: fmt.Sprintf("f%03d.bas", i), Text: "Print 1\n"}
	}
	manyBody, err := json.Marshal(map[string]any{"files": many})
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		name, path, body string
		status           int
		code             string
	}{
		{"invalid json", wasbasCheckPath, `{"files":`, http.StatusBadRequest, "invalid_json"},
		{"empty body", wasbasBuildPath, "", http.StatusBadRequest, "invalid_json"},
		{"unknown field", wasbasCheckPath, `{"files":[],"bogus":1}`, http.StatusBadRequest, "invalid_json"},
		{"unknown file field", wasbasBuildPath, `{"files":[{"path":"main.bas","text":"Print 1","mode":1}]}`, http.StatusBadRequest, "invalid_json"},
		{"profile is not a check field", wasbasCheckPath, `{"files":[{"path":"main.bas","text":"Print 1"}],"profile":"ide"}`, http.StatusBadRequest, "invalid_json"},
		{"two values", wasbasFormatPath, `{"text":""} {}`, http.StatusBadRequest, "invalid_json"},
		{"check too large", wasbasCheckPath, `{"files":[{"path":"main.bas","text":"` + strings.Repeat("a", wasbasProjectBodyLimit) + `"}]}`, http.StatusRequestEntityTooLarge, "too_large"},
		{"build too large", wasbasBuildPath, `{"files":[{"path":"main.bas","text":"` + strings.Repeat("a", wasbasProjectBodyLimit) + `"}]}`, http.StatusRequestEntityTooLarge, "too_large"},
		{"format too large", wasbasFormatPath, `{"text":"` + strings.Repeat("a", wasbasFormatBodyLimit) + `"}`, http.StatusRequestEntityTooLarge, "too_large"},
		{"dot-dot path", wasbasCheckPath, `{"files":[{"path":"../evil.bas","text":"Print 1"}]}`, http.StatusBadRequest, "bad_path"},
		{"drive path", wasbasBuildPath, `{"files":[{"path":"C:/evil.bas","text":"Print 1"}]}`, http.StatusBadRequest, "bad_path"},
		{"long format path", wasbasFormatPath, `{"path":"` + strings.Repeat("p", wasbasMaxPathBytes) + `.bas","text":""}`, http.StatusBadRequest, "bad_path"},
		{"too many files", wasbasCheckPath, string(manyBody), http.StatusBadRequest, "too_many_files"},
		{"too much source", wasbasCheckPath, `{"files":[{"path":"main.bas","text":"` + strings.Repeat("a", tooMuchSource) + `"}]}`, http.StatusBadRequest, "too_large"},
		{"bad profile", wasbasBuildPath, `{"files":[{"path":"main.bas","text":"Print 1"}],"profile":"turbo"}`, http.StatusBadRequest, "bad_profile"},
	}
	for _, tc := range cases {
		rr := serveWasBas(s, http.MethodPost, tc.path, tc.body, nil)
		if rr.Code != tc.status {
			t.Fatalf("%s: status = %d, want %d; body = %.300s", tc.name, rr.Code, tc.status, rr.Body.String())
		}
		wantWasBasError(t, rr, tc.status, tc.code)
		if tc.status == http.StatusRequestEntityTooLarge && rr.Body.String() != `{"error":"too_large"}` {
			t.Fatalf("%s: body = %s, want {\"error\":\"too_large\"}", tc.name, rr.Body.String())
		}
	}
	if rr := serveWasBas(s, http.MethodPost, wasbasCheckPath, "{", nil); rr.Body.String() != `{"error":"invalid_json"}` {
		t.Fatalf("invalid JSON body = %s, want {\"error\":\"invalid_json\"}", rr.Body.String())
	}
}

func TestWasBasComputeRoutesArePostOnly(t *testing.T) {
	s := newWasBasTestServer(false)
	for _, path := range []string{wasbasCheckPath, wasbasBuildPath, wasbasFormatPath} {
		for _, method := range []string{http.MethodGet, http.MethodHead, http.MethodPut, http.MethodDelete} {
			rr := serveWasBas(s, method, path, "", nil)
			if rr.Code != http.StatusMethodNotAllowed || rr.Header().Get("Allow") != http.MethodPost {
				t.Fatalf("%s %s = %d Allow %q, want 405 Allow POST", method, path, rr.Code, rr.Header().Get("Allow"))
			}
		}
	}
}

func TestWasBasComputeRoutesNeedDesktopRead(t *testing.T) {
	routes := []struct{ path, body string }{
		{wasbasCheckPath, wasbasProjectBody(t, "Print 1\n", nil)},
		{wasbasBuildPath, wasbasProjectBody(t, "Print 1\n", nil)},
		{wasbasFormatPath, `{"text":"Print 1\n"}`},
	}
	anon := newWasBasTestServer(true)
	for _, rt := range routes {
		rr := serveWasBas(anon, http.MethodPost, rt.path, rt.body, nil)
		if rr.Code != http.StatusUnauthorized {
			t.Fatalf("anonymous POST %s = %d, want 401", rt.path, rr.Code)
		}
	}
	s, readToken, writeToken := testDesktopPermissionServer(t)
	for _, rt := range routes {
		// Every route is read scope, the POSTs included: they compute and store nothing.
		if rr := serveWasBas(s, http.MethodPost, rt.path, rt.body, wasbasBearer(readToken)); rr.Code != http.StatusOK {
			t.Fatalf("desktop:read token POST %s = %d %s", rt.path, rr.Code, rr.Body.String())
		}
		rr := serveWasBas(s, http.MethodPost, rt.path, rt.body, wasbasBearer(writeToken))
		if rr.Code != http.StatusForbidden || !strings.Contains(rr.Body.String(), "desktop_scope_required") {
			t.Fatalf("desktop:write-only token POST %s = %d %s, want 403 desktop_scope_required", rt.path, rr.Code, rr.Body.String())
		}
	}
	s.Cfg.VirtualDesktop.ReadOnly = true
	if ro := serveWasBas(s, http.MethodPost, wasbasCheckPath, routes[0].body, wasbasBearer(readToken)); ro.Code != http.StatusOK {
		t.Fatalf("a read-only desktop must still check programs: %d %s", ro.Code, ro.Body.String())
	}
}
