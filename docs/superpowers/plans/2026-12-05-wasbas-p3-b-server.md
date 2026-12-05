# WasBas P3 — Part B: Server

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Part 0 (`2026-12-05-wasbas-p3-0-overview.md`) is the binding contract. This part implements its section 3 row "B Server", tasks B1–B2 of section 13, sections 5.1 and 5.2, and the B1/B2 tests of section 11 (P3-1: lean tests).

**Goal:** The server side of WasBas P3:
- the runner page loads the three new runtime scripts (`gfx2d.js`, `input.js`, `audio.js`) in the frozen order of section 5.1;
- `GET /api/wasbas/asset?path=WasBas/<project>/assets/…` gives the IDE the bytes of one project asset. The IDE forwards them to the runner by `postMessage`, because the runner's CSP allows no network access.

**Architecture:**
- **B1.** `WasBasRunnerPage` gets three more `<script>` tags between `console.js` and `screen-view.js`. The CSP, headers and body stay unchanged. The frozen test constant changes with it.
- **B2.** New file `internal/server/wasbas_asset.go`:
  - `handleWasBasAsset(s)` uses the P2 common rules through `wasbasAllow(s, w, r, http.MethodGet)`: desktop read scope plus `requireDesktopOperation`; a wrong method answers 405 with `Allow: GET` and `{"error":"method_not_allowed"}`.
  - **Path rule** (`validWasBasAssetPath`):
    - `project.ValidatePath`, reached through `service.Project([]service.File{{Path: p}}, "")`, because `internal/server` does not import `project` (change request 2);
    - the prefix `WasBas/`;
    - `assets` as the third segment, with at least one segment after it;
    - no backslash.
  - **Directory.** `wasbasDesktopDir(s)` returns the folder that `/files/desktop/` serves (`server_routes_ui.go:1190-1193`). It reads it under `s.CfgMu.RLock()`. While the virtual desktop is off it reports false, and the answer is 404 `not_found`.
  - **Reading** (`readWasBasAsset`):
    - opens the file with the same root-bound, regular-files-only file system as `readRootBoundFile` (`neuteredFileSystem{rootBoundFileSystem(dir)}`), so symlinks that leave the root are "not found";
    - checks `Stat().Size()` first;
    - reads through `io.LimitReader(f, 16 MiB + 1)`.
  - **Answers.** Errors use the existing `writeWasBasError` with an empty message, so the body is exactly `{"error":"<code>"}`. The 200 answer has exactly the headers of section 5.2.
  - **Registration.** One `mux.HandleFunc` line in `registerWasBasRoutes`. `/api/wasbas/` is already desktop-scoped (P2 B4).
- No other existing file changes.

**Tech Stack:** Go 1.27.4, module `aurago`, standard library only (`net/http`, `net/http/httptest`, `io`, `path`, `path/filepath`, `strconv`, `net/url`). Fixtures: `newWasBasTestServer`, `serveWasBas` and `wantWasBasError` (`wasbas_handlers_test.go`), plus `testDesktopPermissionServer` (already used by `wasbas_runner_test.go`).

**Files:**
- Modify `internal/server/wasbas_runner.go` — `WasBasRunnerPage` script list, header comment (B1).
- Modify `internal/server/wasbas_runner_test.go` — `wasbasFrozenRunnerPage` (B1).
- Create `internal/server/wasbas_asset.go` — `wasbasAssetPath`, `wasbasMaxAssetBytes`, `handleWasBasAsset`, `validWasBasAssetPath`, `wasbasDesktopDir`, `readWasBasAsset` (B2).
- Create `internal/server/wasbas_asset_test.go` — the section 5.2 test (B2).
- Modify `internal/server/wasbas_handlers.go` — one route line in `registerWasBasRoutes` (B2).

**Batches** (Part 0 section 13): B1 in batch 1, B2 in batch 3.
- B1 references three scripts that Part C creates in batch 2 (C2–C4). Until then the runner iframe gets a 404 for each of them. That is harmless: P2's `runner.js` does not use them, and no Go test loads the page in a browser before D2. See change request 8.

**Foreign failures.** `go test ./internal/server -run '(?i)wasbas'` compiles the whole server package. A failure that names no Part B file is foreign: report it and do not fix it.

---

### Task B1: Runner page loads the graphics, input and audio runtimes

**Files:**
- Modify: `internal/server/wasbas_runner.go`
- Test: `internal/server/wasbas_runner_test.go`

- [ ] **Step 1: Impact analysis for `WasBasRunnerPage`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "WasBasRunnerPage" --direction upstream --repo .
```

Expected:
- Callers: `handleWasBasRunner` (`internal/server/wasbas_runner.go`) and `TestWasBasRunnerPageIsFrozen` (`wasbas_runner_test.go`).
- Risk LOW or UNKNOWN. On HIGH or CRITICAL: stop and report.
- On UNKNOWN or an empty caller set, confirm with `git grep -n "WasBasRunnerPage" -- internal/server` and report. Expected hits: the definition, the call in `handleWasBasRunner`, and the test.

- [ ] **Step 2: Change the frozen page in the test**

Edit: `internal/server/wasbas_runner_test.go`
Old:
```go
const wasbasFrozenRunnerPage = `<!doctype html><html lang="en" data-wb-parent="ORIGIN"><head><meta charset="utf-8"><title>WasBas</title><link rel="stylesheet" href="ORIGIN/css/wasbas-runner.css"><script src="ORIGIN/js/wasbas/runtime/core.js"></script><script src="ORIGIN/js/wasbas/runtime/console.js"></script><script src="ORIGIN/js/wasbas/runtime/screen-view.js"></script><script src="ORIGIN/js/wasbas/runtime/runner.js"></script></head><body><div id="wb-screen" class="wb-screen" tabindex="0"></div></body></html>`
```
New:
```go
const wasbasFrozenRunnerPage = `<!doctype html><html lang="en" data-wb-parent="ORIGIN"><head><meta charset="utf-8"><title>WasBas</title><link rel="stylesheet" href="ORIGIN/css/wasbas-runner.css"><script src="ORIGIN/js/wasbas/runtime/core.js"></script><script src="ORIGIN/js/wasbas/runtime/console.js"></script><script src="ORIGIN/js/wasbas/runtime/gfx2d.js"></script><script src="ORIGIN/js/wasbas/runtime/input.js"></script><script src="ORIGIN/js/wasbas/runtime/audio.js"></script><script src="ORIGIN/js/wasbas/runtime/screen-view.js"></script><script src="ORIGIN/js/wasbas/runtime/runner.js"></script></head><body><div id="wb-screen" class="wb-screen" tabindex="0"></div></body></html>`
```

- [ ] **Step 3: Run the server tests, expect the page test to fail**

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```

Expected:
- `--- FAIL: TestWasBasRunnerPageIsFrozen`: the served body lacks the three new script tags.
- The other WasBas tests pass. `TestWasBasAppBrowser` is skipped without `AURAGO_RUN_BROWSER_SMOKE=1`.
- Last line: `FAIL	aurago/internal/server`.

- [ ] **Step 4: Change the page**

Edit: `internal/server/wasbas_runner.go`
Old:
```go
// inline script or style; its five assets are named in the CSP, which allows 'wasm-unsafe-eval'
```
New:
```go
// inline script or style; its eight assets are named in the CSP, which allows 'wasm-unsafe-eval'
```

Edit: `internal/server/wasbas_runner.go`
Old:
```go
		`<script src="` + o + `/js/wasbas/runtime/console.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/screen-view.js"></script>` +
```
New:
```go
		`<script src="` + o + `/js/wasbas/runtime/console.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/gfx2d.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/input.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/audio.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/screen-view.js"></script>` +
```

- [ ] **Step 5: Run the server tests**

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```

Expected: `ok  	aurago/internal/server`.

- [ ] **Step 6: gofmt and vet**

```bash
gofmt -l internal/server/wasbas_runner.go internal/server/wasbas_runner_test.go
go vet ./internal/server
```

Expected: `gofmt` prints nothing; `go vet` exits 0 with no output.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): runner page loads the graphics, input and audio runtimes" -- internal/server/wasbas_runner.go internal/server/wasbas_runner_test.go
```

Expected:
- `detect-changes` lists only `WasBasRunnerPage`, `wasbasFrozenRunnerPage` and the two files. Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 2 files changed.

---

### Task B2: `GET /api/wasbas/asset`

**Files:**
- Create: `internal/server/wasbas_asset.go`
- Modify: `internal/server/wasbas_handlers.go` (one route line in `registerWasBasRoutes`)
- Test: `internal/server/wasbas_asset_test.go`

- [ ] **Step 1: Impact analysis for `registerWasBasRoutes`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "registerWasBasRoutes" --direction upstream --repo .
```

Expected:
- Callers:
  - the route setup in `internal/server/server_routes.go` (next to `registerECalcRoutes`);
  - the test helpers `serveWasBas` (`wasbas_handlers_test.go`) and `wbnbPage` (`wasbas_app_browser_test.go`);
  - the runner tests in `wasbas_runner_test.go`.
- Risk LOW or UNKNOWN (UNKNOWN is expected, Part 0 section 12). On HIGH or CRITICAL: stop and report.
- On UNKNOWN or an empty caller set, confirm with `git grep -n "registerWasBasRoutes" -- internal/server` and report. Expected hits: the definition, `server_routes.go` and the test files only.

- [ ] **Step 2: Write the failing test**

File: `internal/server/wasbas_asset_test.go`
```go
package server

import (
	"bytes"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"testing"
)

// wasbasAssetServer is a WasBas test server whose desktop workspace is a temp folder with the project p. The project
// holds one small asset and one asset of 16 MiB + 1 byte, which is sparse where the file system allows it.
func wasbasAssetServer(t *testing.T) (*Server, []byte) {
	t.Helper()
	dir := t.TempDir()
	assets := filepath.Join(dir, "WasBas", "p", "assets")
	if err := os.MkdirAll(assets, 0o755); err != nil {
		t.Fatal(err)
	}
	small := []byte{0x89, 'P', 'N', 'G', 0, 1, 2, 0xff, '\n'}
	if err := os.WriteFile(filepath.Join(assets, "dot.png"), small, 0o644); err != nil {
		t.Fatal(err)
	}
	big, err := os.Create(filepath.Join(assets, "big.bin"))
	if err != nil {
		t.Fatal(err)
	}
	if err := big.Truncate(wasbasMaxAssetBytes + 1); err != nil {
		_ = big.Close()
		t.Fatal(err)
	}
	if err := big.Close(); err != nil {
		t.Fatal(err)
	}
	s := newWasBasTestServer(false)
	s.Cfg.VirtualDesktop.Enabled = true
	s.Cfg.VirtualDesktop.WorkspaceDir = dir
	return s, small
}

func wasbasAssetTarget(p string) string {
	return wasbasAssetPath + "?path=" + url.QueryEscape(p)
}

// Part 0 section 5.2: 200 with the exact bytes and headers, 400 outside assets/, 404, 413 above 16 MiB, 405 for POST.
func TestWasBasAssetServesProjectAssets(t *testing.T) {
	s, small := wasbasAssetServer(t)

	rr := serveWasBas(s, http.MethodGet, wasbasAssetTarget("WasBas/p/assets/dot.png"), "", nil)
	if rr.Code != http.StatusOK || !bytes.Equal(rr.Body.Bytes(), small) {
		t.Fatalf("asset = %d %q, want 200 with %q", rr.Code, rr.Body.Bytes(), small)
	}
	for name, want := range map[string]string{
		"Content-Type":            "application/octet-stream",
		"Cache-Control":           "no-store",
		"X-Content-Type-Options":  "nosniff",
		"Content-Security-Policy": "default-src 'none'",
		"Content-Length":          strconv.Itoa(len(small)),
	} {
		if got := rr.Header().Get(name); got != want {
			t.Errorf("%s = %q, want %q", name, got, want)
		}
	}

	wantWasBasError(t, serveWasBas(s, http.MethodGet, wasbasAssetTarget("WasBas/p/src/main.bas"), "", nil), http.StatusBadRequest, "bad_path")
	wantWasBasError(t, serveWasBas(s, http.MethodGet, wasbasAssetTarget("WasBas/p/assets/missing.png"), "", nil), http.StatusNotFound, "not_found")
	wantWasBasError(t, serveWasBas(s, http.MethodGet, wasbasAssetTarget("WasBas/p/assets/big.bin"), "", nil), http.StatusRequestEntityTooLarge, "too_large")

	rr = serveWasBas(s, http.MethodPost, wasbasAssetTarget("WasBas/p/assets/dot.png"), "", nil)
	wantWasBasError(t, rr, http.StatusMethodNotAllowed, "method_not_allowed")
	if got := rr.Header().Get("Allow"); got != "GET" {
		t.Fatalf("Allow = %q, want GET", got)
	}
}
```

- [ ] **Step 3: Run the server tests, expect a build failure**

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```

Expected:
- `undefined: wasbasMaxAssetBytes` and `undefined: wasbasAssetPath` in `wasbas_asset_test.go`.
- Last line: `FAIL	aurago/internal/server [build failed]`.

- [ ] **Step 4: Create the handler**

File: `internal/server/wasbas_asset.go`
```go
package server

// GET /api/wasbas/asset?path=WasBas/<project>/assets/… (P3 Part 0 section 5.2) hands one project asset to the WasBas
// IDE. The IDE forwards it to the sandboxed runner by postMessage, because the runner's CSP allows no network access.
// The file is read below the desktop workspace with the root-bound, regular-files-only file system of /files/desktop/.
// Symlinks that leave the root count as not found, and the size is checked before the bytes are read.

import (
	"io"
	"net/http"
	"path"
	"path/filepath"
	"strconv"
	"strings"

	"aurago/internal/wasbas/service"
)

const (
	wasbasAssetPath     = "/api/wasbas/asset"
	wasbasMaxAssetBytes = 16 << 20
)

// handleWasBasAsset serves GET /api/wasbas/asset. It answers 200 with the bytes, or {"error":code} with 400
// bad_path, 404 not_found, 413 too_large or 405 (Allow: GET).
func handleWasBasAsset(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodGet) {
			return
		}
		rel := r.URL.Query().Get("path")
		if !validWasBasAssetPath(rel) {
			writeWasBasError(w, http.StatusBadRequest, "bad_path", "")
			return
		}
		dir, ok := wasbasDesktopDir(s)
		if !ok {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		data, status, code := readWasBasAsset(dir, rel)
		if status != http.StatusOK {
			writeWasBasError(w, status, code, "")
			return
		}
		h := w.Header()
		h.Set("Content-Type", "application/octet-stream")
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Content-Security-Policy", "default-src 'none'")
		h.Set("Content-Length", strconv.Itoa(len(data)))
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(data)
	}
}

// validWasBasAssetPath is the path rule of section 5.2:
//   - project.ValidatePath, checked through service.Project because the server does not import project;
//   - the prefix WasBas/;
//   - assets as the third segment, with a file name after it.
//
// A backslash is refused too, so the segments the rule sees are the ones the file system sees.
func validWasBasAssetPath(p string) bool {
	if strings.ContainsRune(p, '\x5c') {
		return false
	}
	if _, err := service.Project([]service.File{{Path: p}}, ""); err != nil {
		return false
	}
	segs := strings.Split(p, "/")
	return len(segs) >= 4 && segs[0] == "WasBas" && segs[2] == "assets"
}

// wasbasDesktopDir is the folder /files/desktop/ serves (server_routes_ui.go), read under CfgMu. It reports false
// while the virtual desktop is off.
func wasbasDesktopDir(s *Server) (string, bool) {
	s.CfgMu.RLock()
	defer s.CfgMu.RUnlock()
	if s.Cfg == nil || !s.Cfg.VirtualDesktop.Enabled {
		return "", false
	}
	dir := s.Cfg.VirtualDesktop.WorkspaceDir
	if strings.TrimSpace(dir) == "" {
		dir = filepath.Join(s.Cfg.Directories.WorkspaceDir, "virtual_desktop")
	}
	return dir, true
}

// readWasBasAsset opens rel below dir and reads it when it is at most wasbasMaxAssetBytes. It opens through the
// root-bound file system that readRootBoundFile uses, but checks the size before reading. It returns the bytes with
// 200, or the status and error code of the failure.
func readWasBasAsset(dir, rel string) ([]byte, int, string) {
	f, err := neuteredFileSystem{rootBoundFileSystem(dir)}.Open(path.Clean("/" + rel))
	if err != nil {
		return nil, http.StatusNotFound, "not_found"
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return nil, http.StatusNotFound, "not_found"
	}
	if info.Size() > wasbasMaxAssetBytes {
		return nil, http.StatusRequestEntityTooLarge, "too_large"
	}
	data, err := io.ReadAll(io.LimitReader(f, wasbasMaxAssetBytes+1))
	if err != nil {
		return nil, http.StatusNotFound, "not_found"
	}
	if len(data) > wasbasMaxAssetBytes {
		return nil, http.StatusRequestEntityTooLarge, "too_large"
	}
	return data, http.StatusOK, ""
}
```

- [ ] **Step 5: Register the route**

Edit: `internal/server/wasbas_handlers.go`
Old:
```go
	mux.HandleFunc(wasbasExamplesPath+"/", handleWasBasExample(s))
	mux.HandleFunc(wasbasRunnerPath, handleWasBasRunner(s))
}
```
New:
```go
	mux.HandleFunc(wasbasExamplesPath+"/", handleWasBasExample(s))
	mux.HandleFunc(wasbasRunnerPath, handleWasBasRunner(s))
	mux.HandleFunc(wasbasAssetPath, handleWasBasAsset(s))
}
```

- [ ] **Step 6: Run the server tests**

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```

Expected:
- `ok  	aurago/internal/server`. `TestWasBasAssetServesProjectAssets` passes.
- `TestWasBasMuxRoutesEveryPath` still passes: it expects 404 only for paths the asset route does not match.

- [ ] **Step 7: gofmt and vet**

```bash
gofmt -l internal/server/wasbas_asset.go internal/server/wasbas_asset_test.go internal/server/wasbas_handlers.go
go vet ./internal/server
```

Expected: `gofmt` prints nothing; `go vet` exits 0 with no output.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): GET /api/wasbas/asset serves project assets to the IDE" -- internal/server/wasbas_asset.go internal/server/wasbas_asset_test.go internal/server/wasbas_handlers.go
```

Expected:
- `detect-changes` lists `registerWasBasRoutes` plus the new symbols of `wasbas_asset.go` and its test. Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 3 files changed.
