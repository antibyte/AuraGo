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
	"os"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/wasbas/examples"
	"aurago/internal/wasbas/reference"
	"aurago/internal/wasbas/service"
	"aurago/internal/wasbas/wasm"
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

func TestWasBasBuildSIMDNegotiation(t *testing.T) {
	s := newWasBasTestServer(false)
	const src = "Dim a(82) As Single\nDim i, r As Integer\nFor r = 1 To 32\n For i = 0 To 82\n  a(i) = a(i) + CSng(1.25)\n Next\nNext\nPrint a(82)\n"
	for _, tt := range []struct {
		profile    string
		capability string
		want       bool
	}{
		{"release", "", false},
		{"release", `,"simd":false`, false},
		{"release", `,"simd":true`, true},
		{"ide", `,"simd":true`, false},
		{"debug", `,"simd":true`, false},
	} {
		body := wasbasProjectBody(t, src, map[string]string{"profile": tt.profile})
		body = strings.TrimSuffix(body, "}") + tt.capability + "}"
		var resp service.BuildResponse
		decodeWasBasBody(t, serveWasBas(s, http.MethodPost, wasbasBuildPath, body, nil), &resp)
		if !resp.OK {
			t.Fatalf("%s build: %v", tt.profile, resp.Diagnostics)
		}
		bin, err := base64.StdEncoding.DecodeString(resp.WasmB64)
		if err != nil {
			t.Fatal(err)
		}
		m, err := wasm.Decode(bin)
		if err != nil {
			t.Fatal(err)
		}
		vector := false
		for _, fn := range m.Code {
			for _, l := range fn.Locals {
				vector = vector || l.Type == wasm.V128
			}
		}
		if vector != tt.want {
			t.Errorf("%s %s: vector locals = %v, want %v", tt.profile, tt.capability, vector, tt.want)
		}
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

func TestWasBasReferenceServesETagAnd304(t *testing.T) {
	s := newWasBasTestServer(false)
	wantBody, wantETag := reference.JSON("de")
	rr := serveWasBas(s, http.MethodGet, wasbasReferencePath+"?lang=de", "", nil)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %.300s", rr.Code, rr.Body.String())
	}
	if got := rr.Header().Get("Content-Type"); got != "application/json; charset=utf-8" {
		t.Fatalf("Content-Type = %q", got)
	}
	if got := rr.Header().Get("Cache-Control"); got != "private, no-cache" {
		t.Fatalf("Cache-Control = %q, want private, no-cache", got)
	}
	etag := rr.Header().Get("ETag")
	if etag != wantETag || !strings.HasPrefix(etag, `"wbref-`) || !strings.HasSuffix(etag, `"`) {
		t.Fatalf("ETag = %q, want %q (a quoted wbref- tag)", etag, wantETag)
	}
	if !bytes.Equal(rr.Body.Bytes(), wantBody) {
		t.Fatal("the body differs from reference.JSON(\"de\")")
	}
	var doc struct {
		Lang string `json:"lang"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &doc); err != nil || doc.Lang != "de" {
		t.Fatalf("reference lang = %q (%v), want de", doc.Lang, err)
	}
	for _, match := range []string{etag, "W/" + etag, `"other", ` + etag} {
		nm := serveWasBas(s, http.MethodGet, wasbasReferencePath+"?lang=de", "", map[string]string{"If-None-Match": match})
		if nm.Code != http.StatusNotModified || nm.Body.Len() != 0 || nm.Header().Get("ETag") != etag {
			t.Fatalf("If-None-Match %q: status %d, %d bytes, ETag %q", match, nm.Code, nm.Body.Len(), nm.Header().Get("ETag"))
		}
	}
	stale := serveWasBas(s, http.MethodGet, wasbasReferencePath+"?lang=de", "", map[string]string{"If-None-Match": `"wbref-0000000000000000"`})
	if stale.Code != http.StatusOK || stale.Body.Len() == 0 {
		t.Fatalf("a stale If-None-Match must get the document, got %d with %d bytes", stale.Code, stale.Body.Len())
	}
	head := serveWasBas(s, http.MethodHead, wasbasReferencePath+"?lang=de", "", nil)
	if head.Code != http.StatusOK || head.Body.Len() != 0 || head.Header().Get("ETag") != etag {
		t.Fatalf("HEAD: status %d, %d bytes, ETag %q", head.Code, head.Body.Len(), head.Header().Get("ETag"))
	}
	_, enETag := reference.JSON("en")
	if got := serveWasBas(s, http.MethodGet, wasbasReferencePath+"?lang=xx", "", nil).Header().Get("ETag"); got != enETag {
		t.Fatalf("lang=xx ETag = %q, want the English %q", got, enETag)
	}
}

func TestWasBasExamplesListIsLocalized(t *testing.T) {
	s := newWasBasTestServer(false)
	rr := serveWasBas(s, http.MethodGet, wasbasExamplesPath+"?lang=de", "", nil)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %.300s", rr.Code, rr.Body.String())
	}
	if got := rr.Header().Get("Cache-Control"); got != "no-store" {
		t.Fatalf("Cache-Control = %q, want no-store", got)
	}
	var got wasbasExampleList
	decodeWasBasBody(t, rr, &got)
	want := examples.List("de")
	english := examples.List("en")
	ids := examples.IDs()
	if len(ids) < 10 || len(got.Examples) != len(ids) || len(want) != len(ids) || len(english) != len(ids) {
		t.Fatalf("examples = %d (package: %d de, %d en, %d ids), want all package demos and at least 10", len(got.Examples), len(want), len(english), len(ids))
	}
	german := 0
	for i, ex := range got.Examples {
		if ex.ID != ids[i] || ex.Order != want[i].Order {
			t.Fatalf("example %d = %s order %d, want %s order %d", i, ex.ID, ex.Order, ids[i], want[i].Order)
		}
		if ex.Title == "" || ex.Title != want[i].Title {
			t.Fatalf("%s title = %q, want the German %q", ex.ID, ex.Title, want[i].Title)
		}
		if ex.Title != english[i].Title {
			german++
		}
	}
	if german == 0 {
		t.Fatal("lang=de answered no German title")
	}
	var fallback wasbasExampleList
	decodeWasBasBody(t, serveWasBas(s, http.MethodGet, wasbasExamplesPath+"?lang=xx", "", nil), &fallback)
	if len(fallback.Examples) != len(ids) {
		t.Fatalf("lang=xx: %d examples, want %d", len(fallback.Examples), len(ids))
	}
	for i, ex := range fallback.Examples {
		if ex.Title != english[i].Title {
			t.Fatalf("lang=xx: %s title = %q, want the English %q", ex.ID, ex.Title, english[i].Title)
		}
	}
}

func TestWasBasExampleDetailCarriesTheProjectFiles(t *testing.T) {
	s := newWasBasTestServer(false)
	id := examples.IDs()[0]
	want, ok := examples.Get(id, "de")
	if !ok || len(want.Files) != 2 {
		t.Fatalf("examples.Get(%q) = ok %v with %d files", id, ok, len(want.Files))
	}
	rr := serveWasBas(s, http.MethodGet, wasbasExamplesPath+"/"+id+"?lang=de", "", nil)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %.300s", rr.Code, rr.Body.String())
	}
	var keys map[string]json.RawMessage
	decodeWasBasBody(t, rr, &keys)
	for _, k := range []string{"id", "title", "description", "tags", "order", "files"} {
		if _, ok := keys[k]; !ok {
			t.Fatalf("detail lacks %q: %.300s", k, rr.Body.String())
		}
	}
	if len(keys) != 6 {
		t.Fatalf("detail has %d keys, want 6: %.300s", len(keys), rr.Body.String())
	}
	var got wasbasExampleDetail
	decodeWasBasBody(t, rr, &got)
	if got.ID != id || got.Title != want.Title || got.Order != want.Order {
		t.Fatalf("detail = %s %q order %d, want %s %q order %d", got.ID, got.Title, got.Order, id, want.Title, want.Order)
	}
	if len(got.Files) != 2 {
		t.Fatalf("files = %d, want 2", len(got.Files))
	}
	manifest := service.File{Path: "wasbas.json", Text: "{\n  \"entry\": \"src/main.bas\"\n}\n"}
	if got.Files[0] != manifest {
		t.Fatalf("files[0] = %+v, want %+v", got.Files[0], manifest)
	}
	if got.Files[1].Path != "src/main.bas" || got.Files[1].Text == "" || got.Files[1].Text != want.Files[1].Text {
		t.Fatalf("files[1] = %s with %d bytes, want src/main.bas with the demo source", got.Files[1].Path, len(got.Files[1].Text))
	}
}

func TestWasBasUnknownExampleIs404(t *testing.T) {
	s := newWasBasTestServer(false)
	for _, target := range []string{wasbasExamplesPath + "/no-such-demo", wasbasExamplesPath + "/", wasbasExamplesPath + "/mandelbrot/extra"} {
		rr := serveWasBas(s, http.MethodGet, target, "", nil)
		wantWasBasError(t, rr, http.StatusNotFound, "not_found")
		if rr.Body.String() != `{"error":"not_found"}` {
			t.Fatalf("GET %s body = %s, want {\"error\":\"not_found\"}", target, rr.Body.String())
		}
	}
}

func TestWasBasReadRoutesCheckMethodAndSession(t *testing.T) {
	s := newWasBasTestServer(false)
	for _, tc := range []struct{ method, target, allow string }{
		{http.MethodPost, wasbasReferencePath, "GET, HEAD"},
		{http.MethodPost, wasbasExamplesPath, http.MethodGet},
		{http.MethodDelete, wasbasExamplesPath + "/mandelbrot", http.MethodGet},
	} {
		rr := serveWasBas(s, tc.method, tc.target, "", nil)
		if rr.Code != http.StatusMethodNotAllowed || rr.Header().Get("Allow") != tc.allow {
			t.Fatalf("%s %s = %d Allow %q, want 405 Allow %q", tc.method, tc.target, rr.Code, rr.Header().Get("Allow"), tc.allow)
		}
	}
	anon := newWasBasTestServer(true)
	for _, target := range []string{wasbasReferencePath, wasbasExamplesPath, wasbasExamplesPath + "/mandelbrot"} {
		if rr := serveWasBas(anon, http.MethodGet, target, "", nil); rr.Code != http.StatusUnauthorized {
			t.Fatalf("anonymous GET %s = %d, want 401", target, rr.Code)
		}
	}
}

func TestWasBasRoutesAreRegisteredAndDesktopScoped(t *testing.T) {
	source, err := os.ReadFile("server_routes.go")
	if err != nil {
		t.Fatalf("read server_routes.go: %v", err)
	}
	if got := strings.Count(string(source), "registerWasBasRoutes(mux, s)"); got != 1 {
		t.Fatalf("server_routes.go calls registerWasBasRoutes(mux, s) %d times, want 1", got)
	}
	paths := []string{wasbasCheckPath, wasbasBuildPath, wasbasFormatPath, wasbasReferencePath, wasbasExamplesPath, wasbasExamplesPath + "/mandelbrot", wasbasRunnerPath}
	for _, path := range paths {
		if !isDesktopScopedAPIPath(path) {
			t.Errorf("%s must be a desktop-scoped path, so desktop tokens reach it (P2-19)", path)
		}
		if isAuthBypassed(path) || isAdminProtectedPath(path) {
			t.Errorf("%s must stay behind the session or a desktop token", path)
		}
	}
	s, readToken, writeToken := testDesktopPermissionServer(t)
	for _, path := range []string{wasbasReferencePath, wasbasExamplesPath, wasbasExamplesPath + "/mandelbrot", wasbasRunnerPath} {
		if !validRouteBearer(s, readToken, path, http.MethodGet) {
			t.Errorf("a desktop:read token must pass the bearer middleware for GET %s", path)
		}
		if validRouteBearer(s, writeToken, path, http.MethodGet) {
			t.Errorf("a desktop:write-only token must not pass the bearer middleware for GET %s", path)
		}
	}
	// The bearer middleware asks for desktop:write on every desktop POST (desktopMethodScope), the
	// handlers then for desktop:read, so an API client needs a token with both scopes for the POSTs.
	readWrite, _, err := s.TokenManager.Create("wasbas rw", []string{desktopScopeRead, desktopScopeWrite}, nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{wasbasCheckPath, wasbasBuildPath, wasbasFormatPath} {
		if !validRouteBearer(s, readWrite, path, http.MethodPost) {
			t.Errorf("a desktop read+write token must pass the bearer middleware for POST %s", path)
		}
	}
}

// TestWasBasMuxRoutesEveryPath checks the routing table: every path lands on its own handler (its
// Allow header tells which), and nothing else below the WasBas prefixes is routed.
func TestWasBasMuxRoutesEveryPath(t *testing.T) {
	s := newWasBasTestServer(false)
	for _, tc := range []struct{ path, method, allow string }{
		{wasbasCheckPath, http.MethodGet, http.MethodPost},
		{wasbasBuildPath, http.MethodGet, http.MethodPost},
		{wasbasFormatPath, http.MethodGet, http.MethodPost},
		{wasbasReferencePath, http.MethodPost, "GET, HEAD"},
		{wasbasExamplesPath, http.MethodPost, http.MethodGet},
		{wasbasExamplesPath + "/mandelbrot", http.MethodPost, http.MethodGet},
		{wasbasRunnerPath, http.MethodPost, "GET, HEAD"},
	} {
		rr := serveWasBas(s, tc.method, tc.path, "", nil)
		if rr.Code != http.StatusMethodNotAllowed || rr.Header().Get("Allow") != tc.allow {
			t.Errorf("%s %s = %d Allow %q, want 405 Allow %q", tc.method, tc.path, rr.Code, rr.Header().Get("Allow"), tc.allow)
		}
	}
	for _, path := range []string{"/api/wasbas/run", "/api/wasbas/reference/en", "/api/desktop/wasbas/runner/x"} {
		if rr := serveWasBas(s, http.MethodGet, path, "", nil); rr.Code != http.StatusNotFound {
			t.Errorf("GET %s = %d, want 404", path, rr.Code)
		}
	}
}
