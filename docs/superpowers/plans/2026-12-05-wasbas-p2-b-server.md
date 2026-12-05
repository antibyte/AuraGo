# WasBas P2 — Part B: Server (HTTP API + runner page)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve the WasBas IDE from `internal/server`. This part adds:
- `POST /api/wasbas/check`, `/build` and `/format`;
- `GET|HEAD /api/wasbas/reference`;
- `GET /api/wasbas/examples` and `/api/wasbas/examples/<id>`;
- the sandboxed runner page `GET|HEAD /api/desktop/wasbas/runner`.

It covers Part 0 §5, §6.1, P2-18, P2-19 and P2-20.

**Architecture:**
- `wasbas_handlers.go` holds `registerWasBasRoutes(mux, s)` and one handler per route.
  - Every handler calls `requireDesktopOperation(s, w, r, desktopScopeRead, desktopRead)` first, then checks the method (405 + `Allow`).
  - Every route uses the read operation, the POSTs included. So a read-only desktop can still check, build and run.
  - JSON bodies go through `http.MaxBytesReader` and `DisallowUnknownFields`, and must hold exactly one JSON value.
  - A `*http.MaxBytesError` answers 413 `{"error":"too_large"}`. Every other decode error answers 400 `{"error":"invalid_json"}`.
  - A `*service.RequestError` answers 400 `{"error":"<code>","message":"…"}`. Successful answers use `Content-Type: application/json; charset=utf-8` and `Cache-Control: no-store`.
  - `reference` is the exception: it sends `ETag` and `Cache-Control: private, no-cache`, and a matching `If-None-Match` answers 304. It reuses `ecalcETagMatches`.
  - `internal/server` imports only `service`, `examples` and `reference`. It reaches `project.File` fields and `ir.Profile` values without importing those packages.
- **P2-18 file limit.** The handler rejects more than 201 files (200 `.bas` files plus `wasbas.json`) with `too_many_files` before calling `service.Project`, which applies the `.bas`-only limits.
- **Format path.** The path defaults to `main.bas` and must be at most 240 bytes, valid UTF-8 and free of NUL (`bad_path`). It is echoed into every diagnostic, so it must stay short.
- `wasbas_runner.go` copies `storymaker_player.go`: the same Host regex and origin logic under its own names, the frozen CSP and markup from §6.1, and `X-Frame-Options: SAMEORIGIN`.
- `server.go`: the runner path joins `allowDesktopIframe`. `desktop_auth.go`: `/api/wasbas/` joins `isDesktopScopedAPIPath`. `server_routes.go`: one call next to `registerECalcRoutes(mux, s)`.
- **Bearer tokens on the POST routes need both desktop scopes.** The existing bearer middleware (`validRouteBearer` → `desktopMethodScope`) asks for `desktop:write` on every desktop-scoped POST. The handlers then ask for `desktop:read`. So an API client needs a token with both scopes, as for the existing `/api/desktop/chess/commentary`. The IDE uses the session and is not affected. B4 tests this behaviour; it is not a Part 0 change.
- **Task split:** B1–B4 as in Part 0 §13, numbering unchanged. All four run in batch 3, in order:
  - B1 needs A9 (`service`);
  - B2 needs A7 (`reference`) and E1–E5 (all 10 demos);
  - B3 and B4 build on B1–B2.
  - If `go test` fails to compile `internal/wasbas/service` while A10 is in flight, re-run after A10's commit.

**Tech Stack:** Go 1.27.4, module `aurago`, standard library only (`net/http`, `net/http/httptest`, `encoding/json`, `html`, `regexp`). Fixtures: `testDesktopPermissionServer` (desktop_security_test.go) and the ECalc-style `newWasBasTestServer`/`serveWasBas`.

**Files:**
- Create `internal/server/wasbas_handlers.go` — route constants, `registerWasBasRoutes`, the check/build/format/reference/examples handlers, JSON decode and answer helpers.
- Create `internal/server/wasbas_handlers_test.go` — tests for every route (method, auth, invalid or oversized bodies, `bad_path`, results), plus the registration, scope and mux tests.
- Create `internal/server/wasbas_runner.go` — `WasBasRunnerCSP`, `WasBasRunnerPage`, `wasbasRequestOrigin`, `handleWasBasRunner`.
- Create `internal/server/wasbas_runner_test.go` — byte-exact page, CSP and headers through `securityHeadersMiddleware`; HEAD, hostile Host, anonymous and method checks; the frame allow-list.
- Modify `internal/server/server.go` — `allowDesktopIframe` gains `/api/desktop/wasbas/runner`.
- Modify `internal/server/desktop_auth.go` — `isDesktopScopedAPIPath` gains `/api/wasbas/`.
- Modify `internal/server/server_routes.go` — `registerWasBasRoutes(mux, s)` after `registerECalcRoutes(mux, s)`.

---

### Task B1: Handler helpers + check, build, format

**Files:**
- Create: `internal/server/wasbas_handlers.go`
- Test: `internal/server/wasbas_handlers_test.go`

- [ ] **Step 1: Write the failing tests**

File: `internal/server/wasbas_handlers_test.go`
```go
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
```

- [ ] **Step 2: Run the tests, expect a build failure**

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```
Expected: `FAIL	aurago/internal/server [build failed]`, with `undefined: registerWasBasRoutes` (and the `wasbas…Path` / `wasbas…Limit` constants) in the compiler output.

- [ ] **Step 3: Write the handlers**

File: `internal/server/wasbas_handlers.go`
```go
package server

// The WasBas HTTP API (Part 0 section 5). check, build and format compute on the request body
// and store nothing; reference and examples serve data embedded in the binary; the runner page
// is the document of the sandboxed iframe (wasbas_runner.go). Every route is gated like the other
// desktop app routes (a session, or a token with desktop:read) and uses the read operation, so a
// read-only desktop can still check, build and run programs. The handlers pass the request
// context on, so a client that goes away cancels the compile.

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"unicode/utf8"

	"aurago/internal/wasbas/service"
)

const (
	wasbasCheckPath     = "/api/wasbas/check"
	wasbasBuildPath     = "/api/wasbas/build"
	wasbasFormatPath    = "/api/wasbas/format"
	wasbasReferencePath = "/api/wasbas/reference"
	wasbasExamplesPath  = "/api/wasbas/examples"
	wasbasRunnerPath    = "/api/desktop/wasbas/runner"
)

// Request limits (P2-18).
const (
	// wasbasProjectBodyLimit bounds a check or build body.
	wasbasProjectBodyLimit = 4 << 20

	// wasbasFormatBodyLimit bounds a format body: one source of up to 2 MiB plus the JSON around it.
	wasbasFormatBodyLimit = 2<<20 + 64<<10

	// wasbasMaxRequestFiles is project.MaxFiles .bas files plus wasbas.json. The service applies
	// the .bas limit itself; this cap bounds the entries a request can carry at all.
	wasbasMaxRequestFiles = 201

	// wasbasMaxPathBytes is the longest path project.ValidatePath accepts.
	wasbasMaxPathBytes = 240
)

type wasbasCheckRequest struct {
	Files []service.File `json:"files"`
	Entry string         `json:"entry"`
}

type wasbasBuildRequest struct {
	Files   []service.File `json:"files"`
	Entry   string         `json:"entry"`
	Profile string         `json:"profile"`
}

type wasbasFormatRequest struct {
	Path string `json:"path"`
	Text string `json:"text"`
}

// wasbasErrorBody is the body of every WasBas error answer: {"error":"<code>"}, plus a message
// for request errors.
type wasbasErrorBody struct {
	Error   string `json:"error"`
	Message string `json:"message,omitempty"`
}

func registerWasBasRoutes(mux *http.ServeMux, s *Server) {
	mux.HandleFunc(wasbasCheckPath, handleWasBasCheck(s))
	mux.HandleFunc(wasbasBuildPath, handleWasBasBuild(s))
	mux.HandleFunc(wasbasFormatPath, handleWasBasFormat(s))
}

// handleWasBasCheck serves POST /api/wasbas/check. The body is {"files":[{"path","text"}],
// "entry":"main.bas"} (entry optional); the answer is service.CheckResponse: the diagnostics and
// the symbol index of the project.
func handleWasBasCheck(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodPost) {
			return
		}
		var req wasbasCheckRequest
		if !decodeWasBasJSON(w, r, &req, wasbasProjectBodyLimit) || !wasbasFileCountOK(w, req.Files) {
			return
		}
		p, err := service.Project(req.Files, req.Entry)
		if err != nil {
			writeWasBasRequestError(w, err)
			return
		}
		writeWasBasJSON(w, http.StatusOK, service.Check(r.Context(), p))
	}
}

// handleWasBasBuild serves POST /api/wasbas/build. The body is the check body plus an optional
// "profile" (debug, ide or release; empty means ide); the answer is service.BuildResponse. A
// program with errors is a 200 answer with ok false and its diagnostics.
func handleWasBasBuild(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodPost) {
			return
		}
		var req wasbasBuildRequest
		if !decodeWasBasJSON(w, r, &req, wasbasProjectBodyLimit) || !wasbasFileCountOK(w, req.Files) {
			return
		}
		profile, err := service.ParseProfile(req.Profile)
		if err != nil {
			writeWasBasRequestError(w, err)
			return
		}
		p, err := service.Project(req.Files, req.Entry)
		if err != nil {
			writeWasBasRequestError(w, err)
			return
		}
		writeWasBasJSON(w, http.StatusOK, service.Build(r.Context(), p, profile))
	}
}

// handleWasBasFormat serves POST /api/wasbas/format. The body is {"path":"main.bas","text":"..."}
// (path optional, it only names the file in diagnostics); the answer is service.FormatResponse.
func handleWasBasFormat(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodPost) {
			return
		}
		var req wasbasFormatRequest
		if !decodeWasBasJSON(w, r, &req, wasbasFormatBodyLimit) {
			return
		}
		if req.Path == "" {
			req.Path = "main.bas"
		}
		if !validWasBasFormatPath(req.Path) {
			writeWasBasError(w, http.StatusBadRequest, "bad_path", "The path must be valid UTF-8 without NUL and at most 240 bytes long.")
			return
		}
		writeWasBasJSON(w, http.StatusOK, service.Format(req.Path, req.Text))
	}
}

// wasbasAllow gates a WasBas route: a session or a desktop:read token with the read operation
// (P2-19), then the method. A wrong method answers 405 with Allow listing the accepted methods.
func wasbasAllow(s *Server, w http.ResponseWriter, r *http.Request, methods ...string) bool {
	if !requireDesktopOperation(s, w, r, desktopScopeRead, desktopRead) {
		return false
	}
	for _, m := range methods {
		if r.Method == m {
			return true
		}
	}
	w.Header().Set("Allow", strings.Join(methods, ", "))
	writeWasBasError(w, http.StatusMethodNotAllowed, "method_not_allowed", "")
	return false
}

// decodeWasBasJSON reads exactly one JSON value of at most limit bytes into dst and rejects
// unknown fields. On failure it has answered already: 413 too_large when the body passed the
// limit, 400 invalid_json otherwise.
func decodeWasBasJSON(w http.ResponseWriter, r *http.Request, dst any, limit int64) bool {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	err := dec.Decode(dst)
	if err == nil {
		// Only white space may follow the value.
		if extra := dec.Decode(&struct{}{}); !errors.Is(extra, io.EOF) {
			err = extra
			if err == nil {
				err = errors.New("wasbas: more than one JSON value")
			}
		}
	}
	if err == nil {
		return true
	}
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		writeWasBasError(w, http.StatusRequestEntityTooLarge, "too_large", "")
	} else {
		writeWasBasError(w, http.StatusBadRequest, "invalid_json", "")
	}
	return false
}

// wasbasFileCountOK answers 400 too_many_files when a request carries more entries than a
// project can hold (P2-18).
func wasbasFileCountOK(w http.ResponseWriter, files []service.File) bool {
	if len(files) <= wasbasMaxRequestFiles {
		return true
	}
	writeWasBasError(w, http.StatusBadRequest, "too_many_files", "A project sends at most 200 .bas files plus wasbas.json.")
	return false
}

// writeWasBasRequestError answers a service error: a RequestError is the client's fault (400 with
// its code); anything else breaks the service contract and answers 500.
func writeWasBasRequestError(w http.ResponseWriter, err error) {
	var reqErr *service.RequestError
	if errors.As(err, &reqErr) {
		writeWasBasError(w, http.StatusBadRequest, reqErr.Code, reqErr.Message)
		return
	}
	writeWasBasError(w, http.StatusInternalServerError, "internal", "The request could not be processed.")
}

// writeWasBasJSON answers value as JSON with Cache-Control: no-store.
func writeWasBasJSON(w http.ResponseWriter, status int, value any) {
	body, err := json.Marshal(value)
	if err != nil {
		writeWasBasError(w, http.StatusInternalServerError, "internal", "")
		return
	}
	writeWasBasBody(w, status, body)
}

func writeWasBasError(w http.ResponseWriter, status int, code, message string) {
	body, _ := json.Marshal(wasbasErrorBody{Error: code, Message: message})
	writeWasBasBody(w, status, body)
}

func writeWasBasBody(w http.ResponseWriter, status int, body []byte) {
	h := w.Header()
	h.Set("Content-Type", "application/json; charset=utf-8")
	h.Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

// validWasBasFormatPath reports whether a format path is short, valid UTF-8 and free of NUL. The
// path is echoed into every diagnostic, so it must stay small.
func validWasBasFormatPath(p string) bool {
	return len(p) <= wasbasMaxPathBytes && utf8.ValidString(p) && !strings.ContainsRune(p, 0)
}
```

- [ ] **Step 4: Run the tests, expect PASS**

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
gofmt -l internal/server/wasbas_handlers.go internal/server/wasbas_handlers_test.go
```
Expected: `ok  	aurago/internal/server`; `gofmt -l` prints nothing.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): check, build and format HTTP routes" -- internal/server/wasbas_handlers.go internal/server/wasbas_handlers_test.go
```
Expected: detect-changes shows only the two new files (not `partial`/`truncated`; re-run if it is); the helper makes one commit with exactly these two paths.

### Task B2: Reference + examples routes

**Files:**
- Modify: `internal/server/wasbas_handlers.go`
- Test: `internal/server/wasbas_handlers_test.go`

- [ ] **Step 1: Write the failing tests**

Edit: `internal/server/wasbas_handlers_test.go`
Old:
```go
	"aurago/internal/config"
	"aurago/internal/wasbas/service"
)
```
New:
```go
	"aurago/internal/config"
	"aurago/internal/wasbas/examples"
	"aurago/internal/wasbas/reference"
	"aurago/internal/wasbas/service"
)
```

Edit: `internal/server/wasbas_handlers_test.go`
Old:
```go
	s.Cfg.VirtualDesktop.ReadOnly = true
	if ro := serveWasBas(s, http.MethodPost, wasbasCheckPath, routes[0].body, wasbasBearer(readToken)); ro.Code != http.StatusOK {
		t.Fatalf("a read-only desktop must still check programs: %d %s", ro.Code, ro.Body.String())
	}
}
```
New:
```go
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
	if len(got.Examples) != 10 || len(want) != 10 || len(english) != 10 || len(ids) != 10 {
		t.Fatalf("examples = %d (package: %d de, %d en, %d ids), want 10", len(got.Examples), len(want), len(english), len(ids))
	}
	german := 0
	for i, ex := range got.Examples {
		if ex.ID != ids[i] || ex.Order != i+1 {
			t.Fatalf("example %d = %s order %d, want %s order %d", i, ex.ID, ex.Order, ids[i], i+1)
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
	if len(fallback.Examples) != 10 {
		t.Fatalf("lang=xx: %d examples, want 10", len(fallback.Examples))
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
```

- [ ] **Step 2: Run the tests, expect a build failure**

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```
Expected: `FAIL	aurago/internal/server [build failed]` with `undefined: wasbasExampleList` and `undefined: wasbasExampleDetail`.

- [ ] **Step 3: Impact analysis for the registration function**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "registerWasBasRoutes" --direction upstream --repo .
git grep -n "registerWasBasRoutes" -- internal/server
```
Expected:
- The only callers are `serveWasBas` in the tests. The symbol is new since B1, so "not found" or `risk: UNKNOWN` is possible with a stale index.
- `git grep` must list only `wasbas_handlers.go` and `wasbas_handlers_test.go`.
- On HIGH or CRITICAL risk: stop and report the output, and do not edit.

- [ ] **Step 4: Add the routes and handlers**

Edit: `internal/server/wasbas_handlers.go`
Old:
```go
	"aurago/internal/wasbas/service"
)
```
New:
```go
	"aurago/internal/wasbas/examples"
	"aurago/internal/wasbas/reference"
	"aurago/internal/wasbas/service"
)
```

Edit: `internal/server/wasbas_handlers.go`
Old:
```go
	mux.HandleFunc(wasbasFormatPath, handleWasBasFormat(s))
}
```
New:
```go
	mux.HandleFunc(wasbasFormatPath, handleWasBasFormat(s))
	mux.HandleFunc(wasbasReferencePath, handleWasBasReference(s))
	mux.HandleFunc(wasbasExamplesPath, handleWasBasExamples(s))
	mux.HandleFunc(wasbasExamplesPath+"/", handleWasBasExample(s))
}
```

Edit: `internal/server/wasbas_handlers.go`
Old:
```go
func validWasBasFormatPath(p string) bool {
	return len(p) <= wasbasMaxPathBytes && utf8.ValidString(p) && !strings.ContainsRune(p, 0)
}
```
New:
```go
func validWasBasFormatPath(p string) bool {
	return len(p) <= wasbasMaxPathBytes && utf8.ValidString(p) && !strings.ContainsRune(p, 0)
}

// wasbasExampleList is the answer of GET /api/wasbas/examples.
type wasbasExampleList struct {
	Examples []examples.Summary `json:"examples"`
}

// wasbasExampleDetail is the answer of GET /api/wasbas/examples/<id>: the summary fields, then
// the project files (wasbas.json, src/main.bas).
type wasbasExampleDetail struct {
	examples.Summary
	Files []service.File `json:"files"`
}

// handleWasBasReference serves GET|HEAD /api/wasbas/reference?lang=en|de: the language reference
// the editor uses for completion and hover (any other lang is English). The ETag comes from
// reference.JSON; a matching If-None-Match answers 304 without a body.
func handleWasBasReference(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodGet, http.MethodHead) {
			return
		}
		body, etag := reference.JSON(r.URL.Query().Get("lang"))
		h := w.Header()
		h.Set("ETag", etag)
		h.Set("Cache-Control", "private, no-cache")
		if ecalcETagMatches(r.Header.Get("If-None-Match"), etag) {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		h.Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		if r.Method == http.MethodGet {
			_, _ = w.Write(body)
		}
	}
}

// handleWasBasExamples serves GET /api/wasbas/examples?lang=: the demo gallery in Order, with
// German texts for lang=de and English otherwise.
func handleWasBasExamples(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodGet) {
			return
		}
		list := examples.List(r.URL.Query().Get("lang"))
		if list == nil {
			list = []examples.Summary{}
		}
		writeWasBasJSON(w, http.StatusOK, wasbasExampleList{Examples: list})
	}
}

// handleWasBasExample serves GET /api/wasbas/examples/<id>?lang=: one demo with its project
// files. An unknown id answers 404 not_found.
func handleWasBasExample(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodGet) {
			return
		}
		id := strings.TrimPrefix(r.URL.Path, wasbasExamplesPath+"/")
		if id == "" || strings.Contains(id, "/") {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		detail, ok := examples.Get(id, r.URL.Query().Get("lang"))
		if !ok {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		files := make([]service.File, 0, len(detail.Files))
		for _, f := range detail.Files {
			files = append(files, service.File{Path: f.Path, Text: f.Text})
		}
		writeWasBasJSON(w, http.StatusOK, wasbasExampleDetail{Summary: detail.Summary, Files: files})
	}
}
```

- [ ] **Step 5: Run the tests, expect PASS**

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
gofmt -l internal/server/wasbas_handlers.go internal/server/wasbas_handlers_test.go
```
Expected: `ok  	aurago/internal/server`; `gofmt -l` prints nothing.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): reference and examples HTTP routes" -- internal/server/wasbas_handlers.go internal/server/wasbas_handlers_test.go
```
Expected: detect-changes shows only these two files and the new WasBas symbols (not `partial`/`truncated`); one commit with exactly these two paths.

### Task B3: Runner page + CSP + `allowDesktopIframe`

**Files:**
- Create: `internal/server/wasbas_runner.go`
- Modify: `internal/server/wasbas_handlers.go` (one route line), `internal/server/server.go` (`allowDesktopIframe`)
- Test: `internal/server/wasbas_runner_test.go`

- [ ] **Step 1: Check the shared file is clean**

```bash
git diff --quiet -- internal/server/server.go && echo CLEAN || echo BLOCKED
```
Expected: `CLEAN`. On `BLOCKED` (foreign uncommitted changes; the commit helper commits whole files): stop and report BLOCKED.

- [ ] **Step 2: Write the failing tests**

File: `internal/server/wasbas_runner_test.go`
```go
package server

import (
	"crypto/tls"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// wasbasFrozenRunnerPage is the runner markup of Part 0 section 6.1; ORIGIN stands for the
// escaped origin.
const wasbasFrozenRunnerPage = `<!doctype html><html lang="en" data-wb-parent="ORIGIN"><head><meta charset="utf-8"><title>WasBas</title><link rel="stylesheet" href="ORIGIN/css/wasbas-runner.css"><script src="ORIGIN/js/wasbas/runtime/core.js"></script><script src="ORIGIN/js/wasbas/runtime/console.js"></script><script src="ORIGIN/js/wasbas/runtime/screen-view.js"></script><script src="ORIGIN/js/wasbas/runtime/runner.js"></script></head><body><div id="wb-screen" class="wb-screen" tabindex="0"></div></body></html>`

// wasbasFrozenRunnerCSP is the runner CSP of Part 0 section 6.1 (spec section 8.2).
func wasbasFrozenRunnerCSP(origin string) string {
	return "sandbox allow-scripts allow-pointer-lock; default-src 'none'; script-src " + origin + "/js/wasbas/runtime/ " + origin + "/js/vendor/wasbas/ 'wasm-unsafe-eval' blob:; worker-src blob:; style-src " + origin + "/css/wasbas-runner.css; img-src blob: data:; media-src blob:; font-src blob: data:; connect-src blob: data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
}

func wasbasRunnerRequest(method, host, token string) *http.Request {
	r := httptest.NewRequest(method, wasbasRunnerPath, nil)
	r.Host = host
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	return r
}

func TestWasBasRunnerPageIsFrozen(t *testing.T) {
	s, readToken, _ := testDesktopPermissionServer(t)
	mux := http.NewServeMux()
	registerWasBasRoutes(mux, s)
	w := httptest.NewRecorder()
	// Through the security middleware, as in production.
	securityHeadersMiddleware(mux, false, false).ServeHTTP(w, wasbasRunnerRequest(http.MethodGet, "aurago.example:8443", readToken))
	if w.Code != http.StatusOK {
		t.Fatalf("runner = %d %s", w.Code, w.Body.String())
	}
	origin := "http://aurago.example:8443"
	h := w.Header()
	csp := h.Get("Content-Security-Policy")
	if want := wasbasFrozenRunnerCSP(origin); csp != want {
		t.Errorf("CSP =\n%s\nwant\n%s", csp, want)
	}
	if got := WasBasRunnerCSP(origin); got != csp {
		t.Errorf("WasBasRunnerCSP = %q, header = %q", got, csp)
	}
	for _, kv := range [][2]string{
		{"Content-Type", "text/html; charset=utf-8"},
		{"Referrer-Policy", "no-referrer"},
		{"Cache-Control", "no-store"},
		{"X-Content-Type-Options", "nosniff"},
		{"X-Frame-Options", "SAMEORIGIN"},
	} {
		if got := h.Get(kv[0]); got != kv[1] {
			t.Errorf("%s = %q, want %q", kv[0], got, kv[1])
		}
	}
	for _, banned := range []string{"allow-same-origin", "'unsafe-inline'", "'unsafe-eval'"} {
		if strings.Contains(csp, banned) {
			t.Errorf("the runner CSP contains %s", banned)
		}
	}
	if want := strings.ReplaceAll(wasbasFrozenRunnerPage, "ORIGIN", origin); w.Body.String() != want {
		t.Errorf("page:\n%s\nwant:\n%s", w.Body.String(), want)
	}
	if strings.Contains(w.Body.String(), "<style") || strings.Contains(strings.ReplaceAll(w.Body.String(), "<script src=", ""), "<script") {
		t.Error("inline script or style in the runner page")
	}
}

func TestWasBasRunnerRefusesBadRequests(t *testing.T) {
	s, readToken, _ := testDesktopPermissionServer(t)
	handler := handleWasBasRunner(s)

	head := httptest.NewRecorder()
	handler.ServeHTTP(head, wasbasRunnerRequest(http.MethodHead, "aurago.example:8443", readToken))
	if head.Code != http.StatusOK || head.Body.Len() != 0 || head.Header().Get("Content-Security-Policy") == "" {
		t.Errorf("HEAD = %d with %d bytes, CSP %q", head.Code, head.Body.Len(), head.Header().Get("Content-Security-Policy"))
	}
	evil := httptest.NewRecorder()
	handler.ServeHTTP(evil, wasbasRunnerRequest(http.MethodGet, "evil.example/js/wasbas/runtime/ <script>", readToken))
	if evil.Code != http.StatusBadRequest || !strings.Contains(evil.Body.String(), "invalid_host") {
		t.Errorf("hostile Host = %d %s, want 400 invalid_host", evil.Code, evil.Body.String())
	}
	anon := httptest.NewRecorder()
	handler.ServeHTTP(anon, wasbasRunnerRequest(http.MethodGet, "aurago.example:8443", ""))
	if anon.Code != http.StatusUnauthorized {
		t.Errorf("anonymous runner = %d, want 401", anon.Code)
	}
	post := httptest.NewRecorder()
	handler.ServeHTTP(post, wasbasRunnerRequest(http.MethodPost, "aurago.example:8443", readToken))
	if post.Code != http.StatusMethodNotAllowed || post.Header().Get("Allow") != "GET, HEAD" {
		t.Errorf("POST runner = %d Allow %q, want 405 Allow GET, HEAD", post.Code, post.Header().Get("Allow"))
	}
}

func TestWasBasRunnerOriginFollowsTheRequest(t *testing.T) {
	secure := wasbasRunnerRequest(http.MethodGet, "aurago.example:8443", "")
	secure.TLS = &tls.ConnectionState{}
	if got, ok := wasbasRequestOrigin(secure); !ok || got != "https://aurago.example:8443" {
		t.Errorf("TLS origin = %q %v, want https://aurago.example:8443", got, ok)
	}
	if got, ok := wasbasRequestOrigin(wasbasRunnerRequest(http.MethodGet, "[::1]:8080", "")); !ok || got != "http://[::1]:8080" {
		t.Errorf("IPv6 origin = %q %v, want http://[::1]:8080", got, ok)
	}
	for _, host := range []string{"", "a b", "evil.example/x", "host:99999999", `a"b`} {
		if got, ok := wasbasRequestOrigin(wasbasRunnerRequest(http.MethodGet, host, "")); ok {
			t.Errorf("host %q accepted as %q", host, got)
		}
	}
}

func TestWasBasRunnerJoinsTheDesktopFrameList(t *testing.T) {
	stub := securityHeadersMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}), false, false)
	framed := httptest.NewRecorder()
	stub.ServeHTTP(framed, httptest.NewRequest(http.MethodGet, wasbasRunnerPath, nil))
	if got := framed.Header().Get("X-Frame-Options"); got != "" {
		t.Fatalf("runner X-Frame-Options = %q, want none from the middleware (allowDesktopIframe)", got)
	}
	api := httptest.NewRecorder()
	stub.ServeHTTP(api, httptest.NewRequest(http.MethodGet, wasbasCheckPath, nil))
	if got := api.Header().Get("X-Frame-Options"); got != "DENY" {
		t.Fatalf("%s X-Frame-Options = %q, want DENY", wasbasCheckPath, got)
	}
}
```

- [ ] **Step 3: Run the tests, expect a build failure**

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```
Expected: `FAIL	aurago/internal/server [build failed]` with `undefined: WasBasRunnerCSP`, `undefined: handleWasBasRunner` and `undefined: wasbasRequestOrigin`.

- [ ] **Step 4: Write the runner page**

File: `internal/server/wasbas_runner.go`
```go
package server

// The WasBas runner page (GET|HEAD /api/desktop/wasbas/runner) is the document of the sandboxed
// iframe in which the WasBas IDE runs compiled programs (Part 0 section 6.1). The page has no
// inline script or style; its five assets are named in the CSP, which allows 'wasm-unsafe-eval'
// for the module and nothing inline, and connect-src allows only blob: and data:. The sandbox
// directive has allow-scripts and allow-pointer-lock but no allow-same-origin, so the page has an
// opaque origin and cannot read the desktop's cookies, storage or API. data-wb-parent names the
// origin runner.js posts its messages to.

import (
	"html"
	"net/http"
	"net/url"
	"regexp"
	"strings"
)

// wasbasRunnerHostPattern is the host form the page accepts (the Storymaker player's rule); the
// host ends up in a header and in markup.
var wasbasRunnerHostPattern = regexp.MustCompile(`^[A-Za-z0-9.\-]+(:[0-9]{1,5})?$|^\[[0-9A-Fa-f:.]+\](:[0-9]{1,5})?$`)

// WasBasRunnerCSP is the Content-Security-Policy of the runner page for an origin (spec section
// 8.2).
func WasBasRunnerCSP(origin string) string {
	return "sandbox allow-scripts allow-pointer-lock; default-src 'none'; script-src " + origin + "/js/wasbas/runtime/ " + origin + "/js/vendor/wasbas/ 'wasm-unsafe-eval' blob:; worker-src blob:; style-src " + origin + "/css/wasbas-runner.css; img-src blob: data:; media-src blob:; font-src blob: data:; connect-src blob: data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
}

// WasBasRunnerPage is the markup of the runner page (Part 0 section 6.1).
func WasBasRunnerPage(origin string) string {
	o := html.EscapeString(origin)
	return `<!doctype html><html lang="en" data-wb-parent="` + o + `"><head><meta charset="utf-8"><title>WasBas</title>` +
		`<link rel="stylesheet" href="` + o + `/css/wasbas-runner.css">` +
		`<script src="` + o + `/js/wasbas/runtime/core.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/console.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/screen-view.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/runner.js"></script>` +
		`</head><body><div id="wb-screen" class="wb-screen" tabindex="0"></div></body></html>`
}

// wasbasRequestOrigin returns the origin the browser used for this request: the scheme from TLS
// or a trusted proxy header, the host from the request. runner.js posts to this origin, so it
// must be what the browser sees.
func wasbasRequestOrigin(r *http.Request) (string, bool) {
	host := strings.TrimSpace(r.Host)
	if host == "" || !wasbasRunnerHostPattern.MatchString(host) {
		return "", false
	}
	scheme := "http"
	if r.TLS != nil || trustedForwardedRequest(r) && strings.EqualFold(strings.TrimSpace(strings.Split(r.Header.Get("X-Forwarded-Proto"), ",")[0]), "https") {
		scheme = "https"
	}
	return (&url.URL{Scheme: scheme, Host: host}).String(), true
}

// handleWasBasRunner serves GET|HEAD /api/desktop/wasbas/runner. The page needs no workspace and
// no config switch, only a signed-in desktop (a session or a desktop:read token).
func handleWasBasRunner(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodGet, http.MethodHead) {
			return
		}
		origin, ok := wasbasRequestOrigin(r)
		if !ok {
			writeWasBasError(w, http.StatusBadRequest, "invalid_host", "The request has no usable Host header.")
			return
		}
		h := w.Header()
		h.Set("Content-Type", "text/html; charset=utf-8")
		h.Set("Content-Security-Policy", WasBasRunnerCSP(origin))
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		// securityHeadersMiddleware leaves X-Frame-Options off for this path (allowDesktopIframe); the
		// CSP's frame-ancestors 'self' is the rule, and this header says the same to older browsers.
		h.Set("X-Frame-Options", "SAMEORIGIN")
		w.WriteHeader(http.StatusOK)
		if r.Method == http.MethodGet {
			_, _ = w.Write([]byte(WasBasRunnerPage(origin)))
		}
	}
}
```

- [ ] **Step 5: Impact analysis for the registration function**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "registerWasBasRoutes" --direction upstream --repo .
git grep -n "registerWasBasRoutes" -- internal/server
```
Expected:
- The callers are only the WasBas tests (`serveWasBas`, `TestWasBasRunnerPageIsFrozen`). "Not found" or `risk: UNKNOWN` is possible for this new symbol.
- `git grep` lists only `wasbas_handlers.go`, `wasbas_handlers_test.go` and `wasbas_runner_test.go`.
- On HIGH or CRITICAL risk: stop and report.

- [ ] **Step 6: Register the runner route**

Edit: `internal/server/wasbas_handlers.go`
Old:
```go
	mux.HandleFunc(wasbasExamplesPath+"/", handleWasBasExample(s))
}
```
New:
```go
	mux.HandleFunc(wasbasExamplesPath+"/", handleWasBasExample(s))
	mux.HandleFunc(wasbasRunnerPath, handleWasBasRunner(s))
}
```

- [ ] **Step 7: Impact analysis for `securityHeadersMiddleware`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "securityHeadersMiddleware" --direction upstream --repo .
```
Expected:
- The callers are `run` (`internal/server/server_routes.go`, which wraps the whole mux) and tests. The risk may be HIGH because every request passes through it.
- Report the callers, processes and risk level.
- On HIGH or CRITICAL: stop and report BLOCKED with the output. The edit only adds one exact path to the `allowDesktopIframe` list (Part 0 P2-20) and changes nothing for other paths; the coordinator decides whether to go on.

- [ ] **Step 8: Let the runner path be framed**

Edit: `internal/server/server.go`
Old:
```go
		allowDesktopIframe := path == "/api/desktop/bookshelf/reader" || path == "/api/desktop/storymaker/player" || strings.HasPrefix(path, "/files/desktop/") ||
```
New:
```go
		allowDesktopIframe := path == "/api/desktop/bookshelf/reader" || path == "/api/desktop/storymaker/player" || path == "/api/desktop/wasbas/runner" || strings.HasPrefix(path, "/files/desktop/") ||
```

- [ ] **Step 9: Run the tests, expect PASS**

```bash
go test ./internal/server -run '(?i)(wasbas|storymakerplayer|gamemakerpreview)' -count=1
gofmt -l internal/server/wasbas_runner.go internal/server/wasbas_runner_test.go internal/server/wasbas_handlers.go internal/server/server.go
```
Expected: `ok  	aurago/internal/server` (the WasBas tests plus the existing framed-page tests `TestStorymakerPlayerHostPage` and `TestGameMakerPreviewIsTokenScopedAndIframeCompatible`); `gofmt -l` prints nothing.

- [ ] **Step 10: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): sandboxed runner page with frozen CSP" -- internal/server/wasbas_runner.go internal/server/wasbas_runner_test.go internal/server/wasbas_handlers.go internal/server/server.go
```
Expected: detect-changes shows the new runner symbols and `securityHeadersMiddleware` as changed (not `partial`/`truncated`); one commit with exactly these four paths.

### Task B4: `isDesktopScopedAPIPath` + registration + mux-level test

**Files:**
- Modify: `internal/server/desktop_auth.go` (`isDesktopScopedAPIPath`), `internal/server/server_routes.go` (one call in `run`)
- Test: `internal/server/wasbas_handlers_test.go`

- [ ] **Step 1: Check the shared files are clean**

```bash
git diff --quiet -- internal/server/desktop_auth.go internal/server/server_routes.go && echo CLEAN || echo BLOCKED
```
Expected: `CLEAN`. On `BLOCKED`: stop and report BLOCKED.

- [ ] **Step 2: Write the failing tests**

Edit: `internal/server/wasbas_handlers_test.go`
Old:
```go
	"net/http/httptest"
	"strings"
```
New:
```go
	"net/http/httptest"
	"os"
	"strings"
```

Edit: `internal/server/wasbas_handlers_test.go`
Old:
```go
		if rr := serveWasBas(anon, http.MethodGet, target, "", nil); rr.Code != http.StatusUnauthorized {
			t.Fatalf("anonymous GET %s = %d, want 401", target, rr.Code)
		}
	}
}
```
New:
```go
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
```

- [ ] **Step 3: Run the tests, expect FAIL**

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```
Expected: `FAIL` in `TestWasBasRoutesAreRegisteredAndDesktopScoped`, with these messages:
- `server_routes.go calls registerWasBasRoutes(mux, s) 0 times, want 1` (a Fatalf);
- if the source check is temporarily commented out: `must be a desktop-scoped path` for the `/api/wasbas/...` paths.

`TestWasBasMuxRoutesEveryPath` and the B1–B3 tests already pass.

- [ ] **Step 4: Impact analysis for `isDesktopScopedAPIPath`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "isDesktopScopedAPIPath" --direction upstream --repo .
```
Expected:
- The callers are `validRouteBearer` (the auth middleware's bearer branch) and tests (`containers_handlers_test.go`, `docker_manager_auth_test.go`, `game_maker_service_test.go`, `qr_handlers_test.go`, `containers_protection_report_test.go`).
- Report the callers, processes and risk level.
- On HIGH or CRITICAL: stop and report BLOCKED with the output. The edit adds one prefix (Part 0 P2-19). Bearer tokens for `/api/wasbas/` then need desktop scopes instead of `admin`; no other path changes.

- [ ] **Step 5: Add `/api/wasbas/` to the desktop-scoped paths**

Edit: `internal/server/desktop_auth.go`
Old:
```go
		strings.HasPrefix(path, "/api/game-maker/") ||
		strings.HasPrefix(path, "/api/virtual-computers/")
}
```
New:
```go
		strings.HasPrefix(path, "/api/game-maker/") ||
		strings.HasPrefix(path, "/api/virtual-computers/") ||
		strings.HasPrefix(path, "/api/wasbas/")
}
```

- [ ] **Step 6: Impact analysis for the routes registration function**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "run" --direction upstream --repo . --file internal/server/server_routes.go
```
Expected:
- The target is the method `(*Server).run` in `internal/server/server_routes.go`; its caller is the server start path.
- If the CLI rejects `--file`, run it without and pick the `internal/server/server_routes.go` entry.
- Report the callers, processes and risk level.
- On HIGH or CRITICAL: stop and report BLOCKED with the output. The edit adds one route registration call next to `registerECalcRoutes(mux, s)`; the routes are exact WasBas paths and do not shadow existing ones.

- [ ] **Step 7: Register the routes**

Edit: `internal/server/server_routes.go`
Old:
```go
	// ECalc formula catalog (read-only, embedded in the binary)
	registerECalcRoutes(mux, s)
```
New:
```go
	// ECalc formula catalog (read-only, embedded in the binary)
	registerECalcRoutes(mux, s)

	// WasBas IDE: check, build, format, reference, examples and the runner page
	registerWasBasRoutes(mux, s)
```

- [ ] **Step 8: Run the tests, vet and gofmt, expect PASS**

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
go test ./internal/server -run '(?i)(bearer|scope|ContainerRoutes|DockerManager|GameMakerPreview|QR)' -count=1
go vet ./internal/server
gofmt -l internal/server/wasbas_handlers.go internal/server/wasbas_handlers_test.go internal/server/wasbas_runner.go internal/server/wasbas_runner_test.go internal/server/desktop_auth.go internal/server/server_routes.go internal/server/server.go
go build ./...
```
Expected:
- both `go test` runs print `ok  	aurago/internal/server`;
- `go vet` prints nothing;
- `gofmt -l` prints nothing;
- `go build ./...` succeeds.

If a non-WasBas test in the second run fails, report it with its output and do not fix it.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): register the WasBas routes and scope them for desktop tokens" -- internal/server/desktop_auth.go internal/server/server_routes.go internal/server/wasbas_handlers_test.go
```
Expected:
- detect-changes shows `isDesktopScopedAPIPath`, `run` and the new tests as changed. It must not be `partial` or `truncated`; re-run if it is. Report the risk it lists.
- One commit with exactly these three paths.
