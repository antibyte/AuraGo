# WasBas P4c — Part K: Save route and store mirror

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A WasBas program's store (SaveData values and QB text files, P4b-29/30, Part J) survives between runs. `GET/PUT /api/wasbas/save?root=WasBas/<name>` keeps the store in `<project>/.wasbas/save/store.json`. The IDE loads the store before each run and passes it in `wb:run`. The runner posts `wb:store` when the store changed: at yields at most every 500 ms, and at exit after CLOSE 0. The IDE PUTs these copies one request at a time, and the latest copy wins. When a load or save fails, the console shows a hint once per run. Security is an exit criterion (§2 exit 6), so every measure is listed in the Self-review with its test.

**Architecture:**
- **K1, server.**
  - **New file.** `internal/server/wasbas_save.go` holds one handler for both methods.
  - **Root.** The root must be exactly `WasBas/<name>`. The check reuses the asset route's `validWasBasAssetPath` and adds `filepath.Localize`. The rest of the path is fixed.
  - **GET** reads the file through `openRegularFileInRoot`, which allows no link on the path and only regular files. It answers the empty store when the file is missing, and 409 `invalid_store` for a damaged file.
  - **PUT body.** The body goes through `decodeWasBasJSON`: the 8 MiB cap applies before decoding, unknown fields and trailing data are refused. Then come version 1 and `host.Store.Check` (J0).
  - **PUT folders.** Every folder on the way is checked with `Lstat` through an `os.Root` and must be a real directory. `.wasbas` and `save` are created with mode 0o700; the project folder is never created.
  - **PUT file.** The store goes to a temporary file in the same folder (O_EXCL, mode 0o600), is synced, then renamed with `fileutil.RenameRootContext`, which goes through the request's publication gate. The answer is 204.
  - **Auth.** GET is a desktop read. PUT is a desktop write (`desktopMethodScope`/`desktopMethodOperation`, the desktop file-route pattern), so it is refused on a read-only desktop and is subject to the global CSRF origin check.
- **K2, runner** (`runner.js`).
  - `checkRunnerMessage` passes `store` only when it is a plain object with version 1; anything else becomes null.
  - `start` hands the store to `R.createHost({store})`.
  - `postStore(r, force)` posts `{type:'wb:store', runId, store: host.storage.snapshot()}` when `host.storage.changes` moved: from `suspend` at most every `STORE_POST_MS` = 500 ms, and from `finish` after `host.storage.closeAll()` for every status (CR-J8).
- **K2, IDE** (`wasbas-run.js`).
  - **Load.** `run()` captures the project root once. `loadStore(root)` uses the IDE's unsaved copy for that root when one exists, otherwise it GETs the store through `api()`. It passes the result in `wb:run`.
  - **Load failure.** The run starts with `store: null` and is not mirrored, so it can never overwrite a store it could not read.
  - **Save.** A `wb:store` of the current run replaces the kept copy, and `saveStores()` PUTs it with `fetch`, one request at a time, latest copy first. It uses `fetch` because a 204 has no body and `api()` tries to parse JSON whenever the URL contains ".json".
  - **Report.** Failures call `onStoreError` once per run. `wasbas.js` prints `wasbas.run.store_failed` as a line of its own, like the sound hint.

**Tech Stack:** Go 1.27 standard library (`os.Root`, `crypto/rand.Text`, `encoding/json`), module `aurago`. Vanilla classic-script browser JS. Node ≥ 22 runs `scripts/wasbas/test-runner-unit.mjs` with a fake env and a fake DOM. Git Bash. Nothing is loaded from the network.

**Files:**
- Create `internal/server/wasbas_save.go` and `internal/server/wasbas_save_test.go` (K1).
- Modify `internal/server/wasbas_handlers.go` (K1): one route line, and the header comment that says every route is a read.
- Modify `ui/js/wasbas/runtime/runner.js`, `ui/js/desktop/apps/wasbas/wasbas-run.js` and `scripts/wasbas/test-runner-unit.mjs` (K2).
- Modify `ui/js/desktop/apps/wasbas/wasbas.js`, `ui/desktop_wasbas_registration_test.go`, `ui/lang/wasbas/en.json` and `ui/lang/wasbas/de.json` (K2, CR-K5).
- Generate the 14 byte copies `ui/lang/wasbas/{cs,da,el,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` (K2).

**Order.**
- K1 runs in batch 8 after J0 (it needs `host.Store`), F0 and F1. It touches no F or J file.
- K2 runs in batch 11 after F1–F3, J1 (`storage.js`, `host.storage`, `RUNTIME_FILES`), J2 and K1. It shares the batch with F4 and H1, which touch none of K2's files.
- G1 (batch 12) edits `runner.js` and `test-runner-unit.mjs` after K2. K2 keeps every G anchor (Self-review, "G anchors").

---

## Part 0 change requests

- **CR-K1 (§8.6): the answers of the save route.**
  - **Change.** §8.6 names only 200, 204 and the request checks. K1 answers `{"error":code}` with these statuses:

    | Status | Code | When |
    |---|---|---|
    | 400 | `bad_path` | bad root |
    | 400 | `invalid_json` | unknown field, trailing value, non-string value, not an object |
    | 400 | `invalid_store` | version not 1, or `Check` fails; the message is `Check`'s fixed text, which quotes no key, name or value |
    | 403 | (desktop gate) | scope or read-only refusal |
    | 404 | `not_found` | desktop off; for PUT, the project folder is missing or a folder on the way is a link, a junction or a file |
    | 405 | `method_not_allowed` | any method but GET and PUT; `Allow: GET, PUT` |
    | 409 | `invalid_store` | GET of a saved file that is over 8 MiB or fails the PUT checks; never its content |
    | 413 | `too_large` | body over 8 MiB, or the encoded file would pass 8 MiB |
    | 500 | `internal` | write failure, logged without content |

  - **PUT 204** carries `Cache-Control: no-store` and no `Content-Type`.
  - **The file** is compact JSON without HTML escaping, plus a newline. PUT refuses a store whose encoding would pass 8 MiB, so GET can always read what PUT wrote.
  - **The route never creates the project folder.**
  - *Evidence:* `internal/server/wasbas_asset.go:24-55` (the asset route's 400/404/413 pattern); `wasbas_handlers.go:167-194` (`decodeWasBasJSON`'s 413/400).
- **CR-K2 (§8.6; P2-19; `wasbas_handlers.go:3-8`): PUT is a desktop write.**
  - **Change.**
    - The handler gates with `requireDesktopOperation(s, w, r, desktopMethodScope(r.Method), desktopMethodOperation(r.Method))`. GET needs a session or `desktop:read`. PUT needs a session or `desktop:write`.
    - On a read-only desktop PUT answers 403 `desktop_readonly`, and the request context gets the run's publication gate.
    - Other methods go through `wasbasAllow` and get 405.
    - The `wasbas_handlers.go` header comment names this exception.
  - *Evidence:*
    - `wasbas_handlers.go:151-165`: every WasBas route uses the read operation;
    - `desktop_handlers_files.go:99`: the write pattern;
    - `auth.go:1237`: the bearer middleware already asks for `desktop:write` on every desktop PUT;
    - `desktop_operation.go:110-142`: `beginDesktopRun` gives the read-only refusal and the gate.
  - *Reason:* the route writes into the desktop workspace.
- **CR-K3 (§8.5, J.10): the runner messages.**
  - `wb:store` is `{type:'wb:store', runId, store}`. It carries `runId`, like every runner→IDE message except `wb:ready` (P2 §6.2), and the IDE accepts it only for its current run.
  - `wb:run.store` is the GET object or null. The runner keeps it only when it is a plain object with `version === 1`, because `storage.js` `createStore` does not check the version.
  - The exit post follows CR-J8.
- **CR-K4 (J.10, "It keeps the latest copy for the next wb:run"): the IDE's load and mirror rule.**
  - **Load.** A copy that a run posted and the server has not taken yet (PUT in flight or refused) is the newest state. The next run of the same project starts from it without a GET; otherwise the IDE GETs.
  - **Load failure.** A failed or malformed GET starts the run with `store: null`, mirroring off, and one report.
  - **Report.** A refused PUT is reported once per run. Its copy stays unsaved, and the next `wb:store` tries again.
  - **No project.** An example preview loads nothing, saves nothing and reports nothing.
- **CR-K5 (§3 row K): K2 also edits the report path.** J.10 says "K2 reports a refused PUT", and a user-visible line needs the app root and a translation. K2 also modifies:
  - `ui/js/desktop/apps/wasbas/wasbas.js`: `onStoreError` prints the hint like `onAudioBlocked`;
  - `ui/desktop_wasbas_registration_test.go`: its `createRunner` marker at line 418 names the new option;
  - `ui/lang/wasbas/en.json` and `de.json`: key `wasbas.run.store_failed`, plus the 14 byte copies from a Generate step.

  No other P4c part edits these files after batch 8 (F0 edits the lang files in batch 8).

---

### Task K1: Save route GET/PUT /api/wasbas/save (batch 8, after J0, F0, F1)

**Files:**
- Create: `internal/server/wasbas_save.go`, `internal/server/wasbas_save_test.go`
- Modify: `internal/server/wasbas_handlers.go` (the header comment and one route line)
- Test: `go test ./internal/server -run '(?i)wasbas' -count=1`

**Minimal tests** (P4b-1, §12 K1). §12 asks for one handler test: round trip, bad root rejected, over quota rejected. `TestWasBasSaveRoute` covers that plus the cheap security cases:
- traversal and other bad roots;
- an oversize body, an unknown field, a non-string value and a trailing value;
- a bad version, a bad key, a bad name and over quota;
- a refused PUT leaves the file unchanged;
- a missing project is not created;
- the 405 Allow header;
- read-only (PUT 403, GET 200);
- a damaged file (409 without its content);
- the token scopes and the bearer middleware.

`TestWasBasSaveRefusesLinkedFolders` checks the symlink escape and skips where links cannot be made.

**Tests this task breaks:** none. `TestWasBasRoutesAreRegisteredAndDesktopScoped` and `TestWasBasMuxRoutesEveryPath` list their paths explicitly.

- [ ] **Step 1: Impact check for the edited function**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "registerWasBasRoutes" --direction upstream --repo .
```
Expected:
- **Callers:** the route setup in `internal/server/server_routes.go`, plus the WasBas tests (`serveWasBas`, `wasbas_app_browser_test.go`, `wasbas_graphics_browser_test.go`).
- **Risk:** LOW or MEDIUM. On HIGH or CRITICAL, stop and report.
- **UNKNOWN:** confirm with `git grep -n "registerWasBasRoutes" -- internal/server` (the definition, one call in `server_routes.go`, the test callers), then go on.

- [ ] **Step 2: Write the failing handler tests**

File: `internal/server/wasbas_save_test.go`
```go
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
```

- [ ] **Step 3: Run the tests and see them fail**

```bash
go test ./internal/server -run '(?i)TestWasBasSave' -count=1
```
Expected: FAIL, build failed with `undefined: wasbasSavePath`, `undefined: wasbasStoreBody` and `undefined: wasbasSaveLimit`.

- [ ] **Step 4: Write the save route**

File: `internal/server/wasbas_save.go`
```go
package server

// GET and PUT /api/wasbas/save?root=WasBas/<project> (P4c Part 0 section 8.6, Part K) keep a program's store,
// {"version":1,"data":{...},"files":{...}} (host.Store, P4b-29), in <project>/.wasbas/save/store.json below the
// desktop workspace. The IDE loads it before a run and saves each wb:store that the runner posts. GET is a read
// like every other WasBas route. PUT is a desktop write like the desktop file routes: a session or a
// desktop:write token, refused on a read-only desktop, behind the global CSRF origin check, and published
// through the publication gate of the request's desktop run.
//
// Security (P4c section 2 exit 6):
//   - root is exactly WasBas/<name> by the asset route's rule (validWasBasAssetPath) plus filepath.Localize;
//     the rest of the path is fixed, so no part of a body ever becomes a path;
//   - GET opens the file with openRegularFileInRoot (no link anywhere on the path, regular files only); PUT
//     checks every folder on the way with Lstat through an os.Root of the workspace and accepts only real
//     directories (no symlink, no junction, no file); os.Root keeps every access inside the workspace;
//   - a PUT body is capped at 8 MiB before decoding and decoded strictly (one object, no unknown field, string
//     values only); then version 1 and host.Store.Check (data keys, file names, quota) must pass;
//   - the file is written to a fresh temporary file in the save folder (O_EXCL, mode 0o600), synced and renamed
//     over store.json; created folders get mode 0o700;
//   - no answer and no log line carries store content.

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"aurago/internal/fileutil"
	"aurago/internal/wasbas/host"
)

const (
	wasbasSavePath = "/api/wasbas/save"

	// wasbasSaveLimit bounds a PUT body and the stored file (section 8.6): a full store of 1 Mi UTF-16 units
	// plus JSON escapes and structure.
	wasbasSaveLimit = 8 << 20

	// wasbasSaveDir is the store's folder below the project folder, wasbasSaveFile its file name (J.11).
	wasbasSaveDir  = ".wasbas/save"
	wasbasSaveFile = "store.json"
)

// errWasBasSaveFolder: the project folder is missing, or a folder on the way is a link, a junction or a file,
// or cannot be created; the handler answers 404 not_found. The other errors mark a saved file that GET
// refuses; errWasBasStoreVer is also the message of a PUT with another version.
var (
	errWasBasSaveFolder = errors.New("wasbas save: no real folder for the store")
	errWasBasStoreSize  = errors.New("wasbas save: the saved file is larger than 8 MiB")
	errWasBasStoreExtra = errors.New("wasbas save: data after the store")
	errWasBasStoreVer   = errors.New("the store version must be 1")
)

// wasbasStoreBody is the JSON form of a store (J.11). host.Store is embedded, so "data" and "files" sit next
// to "version".
type wasbasStoreBody struct {
	Version int `json:"version"`
	host.Store
}

// handleWasBasSave serves GET and PUT /api/wasbas/save?root=WasBas/<name>. GET answers 200 with the store, the
// empty store when none is saved yet. PUT takes the store as its body and answers 204. Errors are
// {"error":code}: 400 bad_path, invalid_json or invalid_store; 403 from the desktop gate; 404 not_found
// (desktop off, or no real project folder for a PUT); 405 (Allow: GET, PUT); 409 invalid_store when the saved
// file is damaged; 413 too_large; 500 internal.
func handleWasBasSave(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasSaveAllow(s, w, r) {
			return
		}
		root := r.URL.Query().Get("root")
		if !validWasBasSaveRoot(root) {
			writeWasBasError(w, http.StatusBadRequest, "bad_path", "")
			return
		}
		dir, ok := wasbasDesktopDir(s)
		if !ok {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		if r.Method == http.MethodGet {
			getWasBasStore(w, dir, root)
			return
		}
		putWasBasStore(s, w, r, dir, root)
	}
}

// wasbasSaveAllow gates the route like the desktop file routes (desktopMethodScope, desktopMethodOperation):
// GET needs a session or desktop:read and the read operation; PUT a session or desktop:write and the write
// operation, which refuses a read-only desktop and gives the request context the run's publication gate. Any
// other method is authenticated like the WasBas reads, then answered 405 with Allow: GET, PUT.
func wasbasSaveAllow(s *Server, w http.ResponseWriter, r *http.Request) bool {
	if r.Method != http.MethodGet && r.Method != http.MethodPut {
		wasbasAllow(s, w, r, http.MethodGet, http.MethodPut)
		return false
	}
	return requireDesktopOperation(s, w, r, desktopMethodScope(r.Method), desktopMethodOperation(r.Method))
}

// validWasBasSaveRoot accepts exactly a project folder WasBas/<name>: the part of a path that
// validWasBasAssetPath accepts in front of "/assets/...", so both routes share one rule. The store path below
// it must also pass filepath.Localize (on Windows that refuses reserved names such as CON).
func validWasBasSaveRoot(root string) bool {
	if strings.Count(root, "/") != 1 || !validWasBasAssetPath(root+"/assets/x") {
		return false
	}
	_, err := filepath.Localize(wasbasStoreRel(root))
	return err == nil
}

// wasbasStoreRel is the slash path of the store file below the workspace.
func wasbasStoreRel(root string) string {
	return root + "/" + wasbasSaveDir + "/" + wasbasSaveFile
}

// getWasBasStore answers GET. A file that is missing, or that openRegularFileInRoot refuses (a link on the
// way, not a regular file), is the empty store. A file over the limit or one that fails the PUT checks
// answers 409 invalid_store without its content.
func getWasBasStore(w http.ResponseWriter, dir, root string) {
	body, err := readWasBasStore(dir, root)
	if errors.Is(err, fs.ErrNotExist) {
		body, err = &wasbasStoreBody{Version: host.StoreVersion}, nil
	}
	if err != nil {
		writeWasBasError(w, http.StatusConflict, "invalid_store", "The saved store is damaged.")
		return
	}
	body.fill()
	writeWasBasJSON(w, http.StatusOK, body)
}

// readWasBasStore reads and checks the saved file. Every failure to open it is fs.ErrNotExist.
func readWasBasStore(dir, root string) (*wasbasStoreBody, error) {
	f, info, err := openRegularFileInRoot(dir, wasbasStoreRel(root))
	if err != nil {
		return nil, err
	}
	defer f.Close()
	if info.Size() > wasbasSaveLimit {
		return nil, errWasBasStoreSize
	}
	data, err := io.ReadAll(io.LimitReader(f, wasbasSaveLimit+1))
	if err != nil {
		return nil, err
	}
	if len(data) > wasbasSaveLimit {
		return nil, errWasBasStoreSize
	}
	var body wasbasStoreBody
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&body); err != nil {
		return nil, err
	}
	if err := dec.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return nil, errWasBasStoreExtra
	}
	if err := checkWasBasStore(&body); err != nil {
		return nil, err
	}
	return &body, nil
}

// checkWasBasStore is the store rule of J.11: version 1 and host.Store.Check (data keys of 1 to 64 units, file
// names in stored form, the quota). Its errors quote no key, name or value.
func checkWasBasStore(b *wasbasStoreBody) error {
	if b.Version != host.StoreVersion {
		return errWasBasStoreVer
	}
	return b.Store.Check()
}

// fill writes nil maps as {} (J.11).
func (b *wasbasStoreBody) fill() {
	if b.Data == nil {
		b.Data = map[string]string{}
	}
	if b.Files == nil {
		b.Files = map[string]string{}
	}
}

// putWasBasStore answers PUT: decode (8 MiB, strict), check, encode, write. Nothing touches the disk before
// the body has passed every check.
func putWasBasStore(s *Server, w http.ResponseWriter, r *http.Request, dir, root string) {
	var body wasbasStoreBody
	if !decodeWasBasJSON(w, r, &body, wasbasSaveLimit) {
		return
	}
	if err := checkWasBasStore(&body); err != nil {
		writeWasBasError(w, http.StatusBadRequest, "invalid_store", err.Error())
		return
	}
	body.fill()
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(&body); err != nil {
		writeWasBasError(w, http.StatusInternalServerError, "internal", "")
		return
	}
	if buf.Len() > wasbasSaveLimit {
		// GET must be able to read every file PUT writes; Go escapes U+2028 and U+2029, which a browser sends raw.
		writeWasBasError(w, http.StatusRequestEntityTooLarge, "too_large", "")
		return
	}
	err := writeWasBasStore(r.Context(), dir, root, buf.Bytes())
	if errors.Is(err, errWasBasSaveFolder) {
		writeWasBasError(w, http.StatusNotFound, "not_found", "")
		return
	}
	if err != nil {
		if s.Logger != nil {
			s.Logger.Warn("wasbas: saving a program store failed", "root", root, "error", err)
		}
		writeWasBasError(w, http.StatusInternalServerError, "internal", "The store could not be saved.")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusNoContent)
}

// writeWasBasStore writes data to <root>/.wasbas/save/store.json through an os.Root of the workspace dir. The
// project folder must exist; .wasbas and save are created with mode 0o700 when missing. Every folder on the
// way must be a real directory by Lstat (no symlink, no junction, no file); otherwise, or when a folder cannot
// be created, it returns errWasBasSaveFolder. The data goes to a fresh temporary file in the save folder
// (O_EXCL, mode 0o600), is synced, and is renamed over store.json with fileutil.RenameRootContext, which goes
// through the request's publication gate. The temporary file never outlives the call.
func writeWasBasStore(ctx context.Context, dir, root string, data []byte) error {
	rt, err := os.OpenRoot(dir)
	if err != nil {
		return errWasBasSaveFolder
	}
	defer rt.Close()
	folder := root + "/" + wasbasSaveDir
	segs := strings.Split(folder, "/") // WasBas, <name>, .wasbas, save
	for i := range segs {
		p := strings.Join(segs[:i+1], "/")
		if i >= 2 {
			_ = rt.Mkdir(p, 0o700) // an entry that exists already is checked below like any other
		}
		info, err := rt.Lstat(p)
		if err != nil || !info.IsDir() {
			return errWasBasSaveFolder
		}
	}
	temp := folder + "/.store-" + rand.Text() + ".tmp"
	f, err := rt.OpenFile(temp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	defer rt.Remove(temp)
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return err
	}
	return fileutil.RenameRootContext(ctx, rt, temp, folder+"/"+wasbasSaveFile)
}
```

- [ ] **Step 5: Register the route and name the exception in the header comment**

Edit: `internal/server/wasbas_handlers.go`
Old:
```go
// is the document of the sandboxed iframe (wasbas_runner.go). Every route is gated like the other
// desktop app routes (a session, or a token with desktop:read) and uses the read operation, so a
// read-only desktop can still check, build and run programs. The handlers pass the request
// context on, so a client that goes away cancels the compile.
```
New:
```go
// is the document of the sandboxed iframe (wasbas_runner.go). Every route is gated like the other
// desktop app routes (a session, or a token with desktop:read) and uses the read operation, so a
// read-only desktop can still check, build and run programs. The one exception is PUT
// /api/wasbas/save (wasbas_save.go), which writes a program's store and is a desktop write. The
// handlers pass the request context on, so a client that goes away cancels the compile.
```

Edit: `internal/server/wasbas_handlers.go`
Old:
```go
	mux.HandleFunc(wasbasAssetPath, handleWasBasAsset(s))
```
New:
```go
	mux.HandleFunc(wasbasAssetPath, handleWasBasAsset(s))
	mux.HandleFunc(wasbasSavePath, handleWasBasSave(s))
```

- [ ] **Step 6: Run the tests and see them pass**

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```
Expected:
- `ok  aurago/internal/server`.
- On Windows without the right to create symbolic links, `TestWasBasSaveRefusesLinkedFolders` reports SKIP. On Linux it runs.

```bash
gofmt -l internal/server/wasbas_save.go internal/server/wasbas_save_test.go internal/server/wasbas_handlers.go
```
Expected: no output.

- [ ] **Step 7: Check the graph changes and commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected: the changed symbols include `registerWasBasRoutes` and the new symbols of `wasbas_save.go`. If the result is partial or UNKNOWN, note it in the report. If it is `truncated`, run it again.

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): save route GET/PUT /api/wasbas/save keeps the program store" -- internal/server/wasbas_save.go internal/server/wasbas_save_test.go internal/server/wasbas_handlers.go
```
Expected: one commit on main with exactly these three paths.

---

### Task K2: IDE and runner mirror the store (batch 11, after F1–F3, J1, J2, K1; with F4 and H1)

**Files:**
- Modify: `ui/js/wasbas/runtime/runner.js`, `ui/js/desktop/apps/wasbas/wasbas-run.js`, `scripts/wasbas/test-runner-unit.mjs`
- Modify (CR-K5): `ui/js/desktop/apps/wasbas/wasbas.js`, `ui/desktop_wasbas_registration_test.go`, `ui/lang/wasbas/en.json`, `ui/lang/wasbas/de.json`
- Generate: `ui/lang/wasbas/{cs,da,el,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` (byte copies of en.json)
- Test: `node scripts/wasbas/test-runner-unit.mjs`; `go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1`

**Minimal tests** (P4b-1, §12 K2). §12 asks for one runner unit test: `wb:run` store in, `wb:store` out. K2 adds two checks to `test-runner-unit.mjs`:
- **The runner session.**
  - a store with a version other than 1 is dropped;
  - a run starts from the `wb:run` store;
  - `wb:store` goes out at the first changed yield, waits for the 500 ms throttle, and goes out once more at exit with the last change;
  - an open writer is committed by CLOSE 0 at a Stop before the exit post.
- **The IDE runner.**
  - the GET comes before `wb:run`, and its store goes into `wb:run`;
  - only one PUT is in flight at a time, and the latest copy wins;
  - stale and malformed `wb:store` messages are ignored;
  - a refused PUT is reported once, and the next run starts from the refused copy without a GET.

There is no browser test. The manual IDE check is in the Self-review.

**Tests this task breaks:**
- **The `checkRunnerMessage` check.** It pins the cleaned `wb:run` (`test-runner-unit.mjs:242`), which now also carries `store: null`. Step 2 updates that line. It is not a G anchor.
- **`TestWasBasAppRootContract`.** Its `createRunner` marker (`ui/desktop_wasbas_registration_test.go:418`) names the new `onStoreError` option. Step 6 updates it.
- **The other runner and IDE checks** are unchanged:
  - their programs never touch the store, so `changes` stays 0 and no `wb:store` is posted;
  - the checks without `assetRoot` do no GET;
  - the asset check's `api` answers the GET with `BUILD_OK`, which is not a store, so that run starts with `store: null` and nothing else changes. Its `fetch` stub sees only the asset request.
- **The line-budget check** stays green. `runner.js` grows by about 25 lines, to about 742 before G1 (about 797 after). `test-runner-unit.mjs` grows by about 85, to about 931 before G1 (about 993 after). Both stay below 1100.

- [ ] **Step 1: Impact checks for every function this task edits**

```bash
for s in checkRunnerMessage createRunnerSession createRunner checkIncoming createApp; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: one report per symbol.
- **Callers.**
  - `checkRunnerMessage`: `R.checkRunnerMessage`, used by the session's `handle` and by `test-runner-unit.mjs`.
  - `createRunnerSession`: `boot`, `test-runner-unit.mjs` and `scripts/wasbas-manual/shot.html`.
  - `createRunner`: `wasbas.js` (`IDE.createRunner`) and `test-runner-unit.mjs`.
  - `checkIncoming`: `onMessage`, inside `createRunner`.
  - `createApp`: `render` in `wasbas.js`.
- **Ambiguous names.** `createApp` and `createRunner` are common names. Judge only the entries in `ui/js/desktop/apps/wasbas/`.
- **Risk.** LOW, MEDIUM or UNKNOWN is fine; for UNKNOWN or a mis-resolved name, confirm with the command below and go on. On HIGH or CRITICAL for the WasBas symbol itself, stop and report.

```bash
git grep -n "checkRunnerMessage\|createRunnerSession\|IDE.createRunner\|function createRunner\|checkIncoming\|function createApp" -- ui/js/wasbas/runtime/runner.js ui/js/desktop/apps/wasbas scripts/wasbas/test-runner-unit.mjs scripts/wasbas-manual/shot.html
```
Expected: the definitions, plus the callers named above.

- [ ] **Step 2: Write the failing runner unit checks**

Edit: `scripts/wasbas/test-runner-unit.mjs`
Old:
```js
  assert.deepEqual(C({ type: 'wb:run', runId: 'a', wasm, fuel: 0.5, profile: 'fast', debugMap: [] }), { type: 'wb:run', runId: 'a', wasm, debugMap: {}, profile: 'ide', fuel: 1000000 });
```
New:
```js
  assert.deepEqual(C({ type: 'wb:run', runId: 'a', wasm, fuel: 0.5, profile: 'fast', debugMap: [] }), { type: 'wb:run', runId: 'a', wasm, debugMap: {}, profile: 'ide', fuel: 1000000, store: null });
```

Edit: `scripts/wasbas/test-runner-unit.mjs`
Old:
```js
check('browser runtime files and this script stay below the line budget', () => {
```
New:
```js
// --- P4c Part K: the program store (wb:run store in, wb:store out) ---

check('a run starts from the wb:run store and posts wb:store at most every 500 ms at yields and after CLOSE 0 at exit', async () => {
  assert.equal(R.checkRunnerMessage(Object.assign(runMsg('k0'), { store: { version: 2, data: {}, files: {} } })).store, null);
  let n = 0;
  const env = fakeEnv({
    instantiate: fakeInstantiate((wb, io, imports) => {
      const save = (text) => imports.wb_io.save_data(4096, io.put(text), 4096, text.length, 1);
      return {
        main() {
          save('a');
          return wb.sleep(1);
        },
        resume() {
          n++;
          save('b' + n);
          return n < 3 ? wb.sleep(1) : 0;
        },
      };
    }),
  });
  const session = R.createRunnerSession(env);
  await session.handle(Object.assign(runMsg('k1'), { store: { version: 1, data: { x: '1' }, files: {} } }));
  env.waits[0].fn();
  env.clock = 600;
  env.waits[1].fn();
  env.waits[2].fn();
  assert.deepEqual(types(env), ['wb:started', 'wb:store', 'wb:store', 'wb:store', 'wb:exit']);
  const stores = env.posted.filter((m) => m.type === 'wb:store');
  assert.deepEqual(stores[0], { type: 'wb:store', runId: 'k1', store: { version: 1, data: { x: '1', a: 'a' }, files: {} } });
  assert.deepEqual(Object.keys(stores[1].store.data), ['x', 'a', 'b1', 'b2'], 'b1 waited for the 500 ms');
  assert.deepEqual(Object.keys(stores[2].store.data), ['x', 'a', 'b1', 'b2', 'b3'], 'the exit sends the last change');
  // An open writer is committed at the end (here a Stop) and only then sent.
  const env2 = fakeEnv({
    instantiate: fakeInstantiate((wb, io, imports) => ({
      main() {
        imports.wb_io.open(4096, io.put('log.txt'), 2, 1, 1);
        imports.wb_io.write(1, 4096, io.put('hi'), 1);
        return wb.sleep(100);
      },
      resume() {
        return 0;
      },
    })),
  });
  const session2 = R.createRunnerSession(env2);
  await session2.handle(runMsg('k2'));
  assert.deepEqual(types(env2), ['wb:started']);
  session2.handle({ type: 'wb:stop', runId: 'k2' });
  assert.deepEqual(types(env2), ['wb:started', 'wb:store', 'wb:exit']);
  assert.deepEqual(env2.posted[1].store, { version: 1, data: {}, files: { 'log.txt': 'hi' } });
  assert.equal(env2.posted[2].status, 'stopped');
});

check('createRunner loads the store before wb:run, PUTs wb:store one at a time (the latest wins) and keeps a refused copy', async () => {
  const dom = useFakeDom();
  const calls = [];
  const puts = [];
  const errors = [];
  const saved = { version: 1, data: { hi: '1' }, files: {} };
  const api = async (url, opts) => {
    calls.push(((opts && opts.method) || 'GET') + ' ' + url);
    return opts && opts.method === 'POST' ? BUILD_OK : saved;
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = (url, opts) => new Promise((resolve) => puts.push({ url, method: opts.method, hi: JSON.parse(opts.body).data.hi, resolve }));
  try {
    const runner = dom.IDE.createRunner({ host: dom.host, api, t: echoT, onStdout() {}, onStatus() {}, onExit() {}, assetRoot: () => 'WasBas/p', onStoreError: () => errors.push('store') });
    const frame = dom.frames[0];
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const store = (hi) => ({ version: 1, data: { hi }, files: {} });
    dom.send(frame, { type: 'wb:ready' });
    await runner.run({ files: [], entry: '', profile: 'ide' });
    assert.deepEqual(calls, ['POST /api/wasbas/build', 'GET /api/wasbas/save?root=WasBas%2Fp']);
    const runId = lastSent(frame, 'wb:run').msg.runId;
    assert.deepEqual(lastSent(frame, 'wb:run').msg.store, saved);
    for (const hi of ['2', '3', '4']) dom.send(frame, { type: 'wb:store', runId, store: store(hi) });
    dom.send(frame, { type: 'wb:store', runId: 'stale', store: store('x') });
    dom.send(frame, { type: 'wb:store', runId, store: { version: 2, data: {}, files: {} } });
    assert.deepEqual(puts.map((p) => [p.method, p.url, p.hi]), [['PUT', '/api/wasbas/save?root=WasBas%2Fp', '2']], 'one PUT at a time');
    puts[0].resolve({ status: 204 });
    await settle();
    assert.deepEqual(puts.map((p) => p.hi), ['2', '4'], 'the latest store wins');
    puts[1].resolve({ status: 413 });
    await settle();
    assert.deepEqual(errors, ['store']);
    dom.send(frame, { type: 'wb:exit', runId, status: 'done', exitCode: 0, error: null, detail: '' });
    await runner.run({ files: [], entry: '', profile: 'ide' });
    assert.deepEqual(lastSent(frame, 'wb:run').msg.store, store('4'), 'the next run starts from the refused copy');
    assert.equal(calls.filter((c) => c.startsWith('GET ')).length, 1);
    runner.dispose();
  } finally {
    globalThis.fetch = realFetch;
  }
});

check('browser runtime files and this script stay below the line budget', () => {
```

- [ ] **Step 3: Run the runner unit tests and see them fail**

```bash
node scripts/wasbas/test-runner-unit.mjs
```
Expected: exit 1 with three `FAIL` blocks, and the last line `wasbas runner unit: 3 of 29 checks failed`.
- `checkRunnerMessage accepts the three IDE messages and cleans wb:run`: `store` is missing.
- `a run starts from the wb:run store…`: `undefined` is not `null`.
- `createRunner loads the store before wb:run…`: the calls lack the GET.

- [ ] **Step 4: Runner: take the store in wb:run, post wb:store at yields and at exit**

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
  const ASSET_ERRORS = ['not_found', 'too_large', 'bad_path', 'no_project', 'network'];
```
New:
```js
  const ASSET_ERRORS = ['not_found', 'too_large', 'bad_path', 'no_project', 'network'];
  // STORE_POST_MS is the shortest time between two wb:store posts at yields (P4c Part K, J.10).
  const STORE_POST_MS = 500;
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
  // checkRunnerMessage returns a cleaned copy of an IDE message (wb:run, wb:stop, wb:focus; Part 0 §6.2;
  // wb:asset, P3 Part 0 §6.1) or null. wb:run needs a non-empty ArrayBuffer; profile, fuel and debugMap fall
  // back to safe defaults.
```
New:
```js
  // checkRunnerMessage returns a cleaned copy of an IDE message (wb:run, wb:stop, wb:focus; Part 0 §6.2;
  // wb:asset, P3 Part 0 §6.1) or null. wb:run needs a non-empty ArrayBuffer; profile, fuel and debugMap fall
  // back to safe defaults. store (P4c Part K) is the IDE's {version: 1, data, files} or null; storage.js drops
  // every entry that breaks the store rules.
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      fuel: Number.isInteger(msg.fuel) && msg.fuel >= 1 && msg.fuel <= FUEL_MAX ? msg.fuel : R.DEFAULT_FUEL,
    };
```
New:
```js
      fuel: Number.isInteger(msg.fuel) && msg.fuel >= 1 && msg.fuel <= FUEL_MAX ? msg.fuel : R.DEFAULT_FUEL,
      store: isPlainObject(msg.store) && msg.store.version === 1 ? msg.store : null,
    };
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      r.audioPosted = true;
      post({ type: 'wb:audio-blocked', runId: r.id });
    }
```
New:
```js
      r.audioPosted = true;
      post({ type: 'wb:audio-blocked', runId: r.id });
    }

    // postStore posts wb:store with a snapshot of the committed store (P4c Part K, J.10) when it changed since the
    // last post: at a yield at most every STORE_POST_MS, at exit (force) always. The IDE saves it.
    function postStore(r, force) {
      const storage = r.host ? r.host.storage : null;
      if (!storage || storage.changes === r.storeChanges) return;
      const now = env.now();
      if (!force && now - r.storeAt < STORE_POST_MS) return;
      r.storeChanges = storage.changes;
      r.storeAt = now;
      post({ type: 'wb:store', runId: r.id, store: storage.snapshot() });
    }
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      if (info.status !== 'done' && env.audioDevice) env.audioDevice.reset();
      post({ type: 'wb:exit', runId: r.id, status: info.status, exitCode: info.exitCode | 0, error: info.error || null, detail: info.detail || '' });
```
New:
```js
      if (info.status !== 'done' && env.audioDevice) env.audioDevice.reset();
      // Every end commits open files (CLOSE 0, P4b-30) and sends a changed store before wb:exit (CR-J8).
      if (r.host && r.host.storage) r.host.storage.closeAll();
      postStore(r, true);
      post({ type: 'wb:exit', runId: r.id, status: info.status, exitCode: info.exitCode | 0, error: info.error || null, detail: info.detail || '' });
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      if (env.now() - r.lastFlush >= STDOUT_FLUSH_MS) flushStdout(r);
      checkAudio(r);
```
New:
```js
      if (env.now() - r.lastFlush >= STDOUT_FLUSH_MS) flushStdout(r);
      checkAudio(r);
      postStore(r, false);
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
        flipping: false, flipped: false, lastPresent: null, canvasShown: false, asset: null, assetSeq: 0, audioPosted: false,
      };
```
New:
```js
        flipping: false, flipped: false, lastPresent: null, canvasShown: false, asset: null, assetSeq: 0, audioPosted: false,
        storeChanges: 0, storeAt: now - STORE_POST_MS,
      };
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
        gamepads: env.gamepads || null,
      });
```
New:
```js
        gamepads: env.gamepads || null,
        store: msg.store,
      });
```

- [ ] **Step 5: IDE runner: load before wb:run, save each wb:store**

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
// Classic script; publishes WasBasIDE.createRunner.
```
New:
```js
// P4c Part K: run() loads the project's store (GET /api/wasbas/save) into wb:run and saves each wb:store of the
// run with PUT, one request at a time. Classic script; publishes WasBasIDE.createRunner.
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
    const SHORTCUTS = ['F5', 'Shift+F5'];
```
New:
```js
    const SHORTCUTS = ['F5', 'Shift+F5'];
    // The program store (P4c Part K): GET loads it before a run, PUT saves each wb:store of the run.
    const SAVE_URL = '/api/wasbas/save?root=';
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
    function clip(value, max) {
        return typeof value === 'string' ? value.slice(0, max) : '';
    }
```
New:
```js
    function clip(value, max) {
        return typeof value === 'string' ? value.slice(0, max) : '';
    }

    // isStore accepts the JSON form of a program store, {version: 1, data: {...}, files: {...}} (P4c Part K). The
    // runner and the save route check every entry; this only keeps other shapes out of wb:run and PUT.
    function isStore(value) {
        return isObject(value) && value.version === 1 && isObject(value.data) && isObject(value.files);
    }
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
            case 'wb:audio-blocked':
                return base;
            default:
                return null;
```
New:
```js
            case 'wb:audio-blocked':
                return base;
            case 'wb:store':
                return isStore(msg.store) ? Object.assign(base, { store: msg.store }) : null;
            default:
                return null;
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
    // createRunner({host, api, t, onStdout, onStatus, onExit, onShortcut?, onBuild?, assetRoot?, onAudioBlocked?}) →
    // {run, stop, restart, focus, fullscreen, isRunning, dispose} (Part 0 §6.4). The iframe is created at once, so it
    // loads while the user edits; run() waits at most READY_TIMEOUT_MS for its wb:ready. assetRoot() names the project
    // folder (WasBas/<name>) that asset requests read from, or null. onAudioBlocked() fires once per run when the
    // runner reports blocked sound (P3 Part 0 §6.2).
```
New:
```js
    // createRunner({host, api, t, onStdout, onStatus, onExit, onShortcut?, onBuild?, assetRoot?, onAudioBlocked?,
    // onStoreError?}) → {run, stop, restart, focus, fullscreen, isRunning, dispose} (Part 0 §6.4). The iframe is
    // created at once, so it loads while the user edits; run() waits at most READY_TIMEOUT_MS for its wb:ready.
    // assetRoot() names the project folder (WasBas/<name>) that asset requests read from and whose store a run loads
    // and saves (P4c Part K), or null. onAudioBlocked() fires once per run when the runner reports blocked sound
    // (P3 Part 0 §6.2); onStoreError() once per run when the store could not be loaded or saved.
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
        let audioBlockedRunId = '';
```
New:
```js
        let audioBlockedRunId = '';
        let runStoreRoot = null; // project folder whose store the current run mirrors, or null (no project, or the load failed)
        let kept = null; // {root, runId, store, saved}: the newest store a run posted, kept for the next run of that project
        let saving = false; // a PUT is in flight
        let storeErrorRunId = '';
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
            else if (msg.type === 'wb:audio-blocked' && audioBlockedRunId !== msg.runId) {
                audioBlockedRunId = msg.runId;
                emit('onAudioBlocked');
            }
        }
```
New:
```js
            else if (msg.type === 'wb:audio-blocked' && audioBlockedRunId !== msg.runId) {
                audioBlockedRunId = msg.runId;
                emit('onAudioBlocked');
            } else if (msg.type === 'wb:store') keepStore(msg.runId, msg.store);
        }
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
        // answerAsset reads one asset of the current run through GET /api/wasbas/asset. It replies wb:asset with the
```
New:
```js
        // reportStoreError tells the app once per run that the store could not be loaded or saved.
        function reportStoreError(runId) {
            if (storeErrorRunId === runId) return;
            storeErrorRunId = runId;
            emit('onStoreError');
        }

        // loadStore returns what a new run of the project folder root starts with: {store, mirror, failed} (P4c Part
        // K). A copy that a run posted but the server has not taken (a PUT in flight or refused) is newer than the
        // saved file and wins; otherwise GET /api/wasbas/save answers. Without a project there is no saved store. A
        // failed load starts the run with an empty store that is not saved (mirror false), so a run never overwrites
        // a store it could not read.
        async function loadStore(root) {
            if (!root) return { store: null, mirror: false, failed: false };
            if (kept && kept.root === root && !kept.saved) return { store: kept.store, mirror: true, failed: false };
            try {
                const body = await api(SAVE_URL + encodeURIComponent(root));
                if (isStore(body)) return { store: body, mirror: true, failed: false };
            } catch (err) {
                // Reported once the run has its id.
            }
            return { store: null, mirror: false, failed: true };
        }

        // keepStore takes a wb:store of the current run: the newest copy replaces one that is not sent yet, and
        // saveStores sends one at a time, so the latest store wins (J.10).
        function keepStore(runId, store) {
            if (!runStoreRoot) return;
            kept = { root: runStoreRoot, runId: runId, store: store, saved: false };
            if (!saving) saveStores();
        }

        // saveStores PUTs kept until the newest copy is saved. It uses fetch, not api(): a 204 has no body, and api()
        // parses JSON for every URL that contains ".json", which a project name may. A refused PUT (413 for a store
        // whose JSON passes 8 MiB, 403 on a read-only desktop, 404 without the project folder) or a network error is
        // reported once per run; the copy stays unsaved, so the next run of the project starts from it and its next
        // wb:store tries again.
        async function saveStores() {
            saving = true;
            try {
                while (kept && !kept.saved) {
                    const item = kept;
                    let ok = false;
                    try {
                        const res = await fetch(SAVE_URL + encodeURIComponent(item.root), { method: 'PUT', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item.store) });
                        ok = res.status === 204;
                    } catch (err) {
                        // A network error, or a store that JSON cannot encode: reported below.
                    }
                    if (!ok) reportStoreError(item.runId);
                    if (kept === item) {
                        item.saved = ok;
                        if (!ok) break;
                    }
                }
            } finally {
                saving = false;
            }
        }

        // answerAsset reads one asset of the current run through GET /api/wasbas/asset. It replies wb:asset with the
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
            building = false;
            runCount++;
            currentRunId = 'run-' + runCount + '-' + Math.random().toString(36).slice(2, 10);
            runAssetRoot = assetRootNow();
            lastRunId = currentRunId;
            running = true;
            const debugMap = isObject(resp.debug_map) ? resp.debug_map : {};
            const profile = PROFILES.indexOf(resp.profile) >= 0 ? resp.profile : req.profile;
            post({ type: 'wb:run', runId: currentRunId, wasm: wasm, debugMap: debugMap, profile: profile, fuel: RUN_FUEL }, [wasm]);
            focus();
```
New:
```js
            const root = assetRootNow();
            const loaded = await loadStore(root);
            if (mine !== seq || disposed) return;
            building = false;
            runCount++;
            currentRunId = 'run-' + runCount + '-' + Math.random().toString(36).slice(2, 10);
            runAssetRoot = root;
            runStoreRoot = loaded.mirror ? root : null;
            lastRunId = currentRunId;
            running = true;
            const debugMap = isObject(resp.debug_map) ? resp.debug_map : {};
            const profile = PROFILES.indexOf(resp.profile) >= 0 ? resp.profile : req.profile;
            post({ type: 'wb:run', runId: currentRunId, wasm: wasm, debugMap: debugMap, profile: profile, fuel: RUN_FUEL, store: loaded.store }, [wasm]);
            if (loaded.failed) reportStoreError(currentRunId);
            focus();
```

- [ ] **Step 6: App root: print the store hint (CR-K5)**

Edit: `ui/js/desktop/apps/wasbas/wasbas.js`
Old:
```js
        const runner = IDE.createRunner({ host: nodes.runner, api, t, onStdout, onStatus, onExit, onShortcut, onBuild, assetRoot, onAudioBlocked });
```
New:
```js
        const runner = IDE.createRunner({ host: nodes.runner, api, t, onStdout, onStatus, onExit, onShortcut, onBuild, assetRoot, onAudioBlocked, onStoreError });
```

Edit: `ui/js/desktop/apps/wasbas/wasbas.js`
Old:
```js
            consolePanel.appendStdout((state.stdoutOpen ? '\n' : '') + t('wasbas.run.audio_blocked') + '\n');
            state.stdoutOpen = false;
        }
```
New:
```js
            consolePanel.appendStdout((state.stdoutOpen ? '\n' : '') + t('wasbas.run.audio_blocked') + '\n');
            state.stdoutOpen = false;
        }

        // onStoreError prints the save hint as a line of its own (P4c Part K): the program's saved data could not be
        // loaded or saved. The runner reports it at most once per run.
        function onStoreError() {
            if (state.disposed) return;
            consolePanel.appendStdout((state.stdoutOpen ? '\n' : '') + t('wasbas.run.store_failed') + '\n');
            state.stdoutOpen = false;
        }
```

Edit: `ui/desktop_wasbas_registration_test.go`
Old:
```go
		"IDE.createRunner({ host: nodes.runner, api, t, onStdout, onStatus, onExit, onShortcut, onBuild, assetRoot, onAudioBlocked })",
```
New:
```go
		"IDE.createRunner({ host: nodes.runner, api, t, onStdout, onStatus, onExit, onShortcut, onBuild, assetRoot, onAudioBlocked, onStoreError })",
```

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.run.audio_blocked": "Click the program to turn on sound",
```
New:
```json
  "wasbas.run.audio_blocked": "Click the program to turn on sound",
  "wasbas.run.store_failed": "The program's saved data could not be loaded or saved",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.run.audio_blocked": "Programm anklicken, um den Ton einzuschalten",
```
New:
```json
  "wasbas.run.audio_blocked": "Programm anklicken, um den Ton einzuschalten",
  "wasbas.run.store_failed": "Die gespeicherten Daten des Programms konnten nicht geladen oder gespeichert werden",
```

- [ ] **Step 7: Generate the 14 locale copies of en.json**

```bash
for l in cs da el es fr hi it ja nl no pl pt sv zh; do cp ui/lang/wasbas/en.json "ui/lang/wasbas/$l.json"; done
```
Expected: no output.

- [ ] **Step 8: Run the tests and see them pass**

```bash
node scripts/wasbas/test-runner-unit.mjs
```
Expected: `wasbas runner unit: 29 checks OK`.

```bash
node --check ui/js/desktop/apps/wasbas/wasbas.js
go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1
```
Expected:
- `node --check` prints nothing.
- `ok  aurago/ui`: `TestWasBasAppRootContract` sees the new marker, and `TestWasBasTranslations` sees the key in en and de and 14 byte copies.

- [ ] **Step 9: Check the graph changes and commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected: the changed symbols include `checkRunnerMessage`, `createRunnerSession`, `createRunner`, `checkIncoming` and `createApp`. If the result is partial or UNKNOWN (expected for browser JS), note it in the report. If it is `truncated`, run it again.

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): IDE and runner mirror the program store through the save route" -- ui/js/wasbas/runtime/runner.js ui/js/desktop/apps/wasbas/wasbas-run.js ui/js/desktop/apps/wasbas/wasbas.js scripts/wasbas/test-runner-unit.mjs ui/desktop_wasbas_registration_test.go ui/lang/wasbas/en.json ui/lang/wasbas/de.json ui/lang/wasbas/cs.json ui/lang/wasbas/da.json ui/lang/wasbas/el.json ui/lang/wasbas/es.json ui/lang/wasbas/fr.json ui/lang/wasbas/hi.json ui/lang/wasbas/it.json ui/lang/wasbas/ja.json ui/lang/wasbas/nl.json ui/lang/wasbas/no.json ui/lang/wasbas/pl.json ui/lang/wasbas/pt.json ui/lang/wasbas/sv.json ui/lang/wasbas/zh.json
```
Expected: one commit on main with exactly these 21 paths.

---

## Self-review

**Part 0 coverage.**

§8.6 (K1):

| Requirement | Where |
|---|---|
| `wasbasSavePath` registered in `registerWasBasRoutes` | K1 Step 5 |
| GET returns 200 with the store, the empty store when missing | `getWasBasStore` |
| PUT returns 204 | `putWasBasStore` |
| root checked by the asset route's helper | `validWasBasSaveRoot` calls `validWasBasAssetPath` |
| 8 MiB body limit | `decodeWasBasJSON` with `wasbasSaveLimit` |
| unknown fields refused | `DisallowUnknownFields` |
| version 1 required | `checkWasBasStore` |
| string values only | `map[string]string` decode gives `invalid_json` |
| keys 1–64 units, file names by P4b-30, quota | `host.Store.Check` (J0) |

§8.5 runner messages (K2):
- `wb:run.store` (CR-K3);
- `wb:store` when changed, at most every 500 ms, and at exit after `closeAll` (CR-J8).

§12:
- K1: one handler test covering round trip, bad root and over quota, plus the security cases.
- K2: one runner unit test (`wb:run` store in, `wb:store` out), plus the IDE side in a second check in the same file.

No browser test.

J.10 and J.11:
- throttle in the runner;
- IDE one PUT at a time, latest wins, latest copy kept (CR-K4);
- refused PUT reported (CR-K5);
- nil maps written as `{}`;
- no path from content.

**Security (§2 exit 6), measure → code → test.**

| Measure | Code | Test |
|---|---|---|
| Path containment: root exactly `WasBas/<name>`, same rule as the asset route, plus `filepath.Localize`; fixed file path, nothing from the body | `validWasBasSaveRoot`, `wasbasStoreRel` | bad-root loop: `../p`, `WasBas/..`, backslash, absolute, extra segment, colon, empty; PUT with `WasBas/..` |
| No symlink or junction escape: GET via `openRegularFileInRoot` (Lstat per component, regular files only); PUT Lstat of every folder through `os.Root`, real directories only; `os.Root` confines every call to the workspace | `readWasBasStore`, `writeWasBasStore` | `TestWasBasSaveRefusesLinkedFolders` (link to a folder outside; GET gives the empty store, PUT 404, outside file unchanged) |
| Project folder never created | `writeWasBasStore` (no Mkdir for segments 0–1) | `WasBas/q` case |
| Body size limit before decoding | `decodeWasBasJSON` (`MaxBytesReader`) | 8 MiB + body → 413 |
| Strict JSON: unknown field, trailing value, non-string value, non-object | `decodeWasBasJSON` | `invalid_json` loop |
| Store rule: version, key, name, quota; errors quote no content | `checkWasBasStore`, `host.Store.Check` | `invalid_store` loop; refused PUTs leave the file byte-equal |
| Written file is readable again (encoded size ≤ 8 MiB) | `putWasBasStore` | code review |
| Atomic write: temp file in the same folder, O_EXCL, Sync, Close, rename via `RenameRootContext` (Windows retry, publication gate), temp removed by defer | `writeWasBasStore` | round trip: the save folder holds only `store.json` |
| Modes: file 0o600, created folders 0o700 | `writeWasBasStore` | round trip (non-Windows) |
| Auth: GET read; PUT session or `desktop:write`; read-only desktop 403; bearer middleware asks write; CSRF origin check by the global middleware (`auth.go:1002`, `auth.go:1051`) for PUT | `wasbasSaveAllow` | read-token PUT 403, write-token PUT passes the gate, `validRouteBearer`, read-only PUT 403 and GET 200, POST 405 with `Allow: GET, PUT` |
| No store content in answers or logs: 409 carries a fixed text; the log line names root and error (paths only) | `getWasBasStore`, `putWasBasStore` | 409 body without "secret" |
| IDE: messages only from the frame window and the current `runId`; shape checked; root captured at run start, never from a message; one PUT at a time; a failed load disables saving for that run | `wasbas-run.js` | the IDE check (stale `runId`, version 2, one PUT, latest wins) |
| Runner: `wb:run.store` only as a plain `{version: 1}` object; `storage.js` drops invalid entries (CR-J9) | `checkRunnerMessage` | session check (version 2 → null) |

**Notes for the security reviewer.**
- **Load.** Requests per IDE are bounded: at most one PUT in flight, and the runner posts at most every 500 ms. A body of up to 8 MiB is held in memory once decoded and once encoded, like the other WasBas POSTs (4 MiB).
- **Race between check and write.** Between the Lstat checks and the open or rename, a concurrent desktop writer could swap a folder for a link. `os.Root` still keeps every access inside the workspace, so the worst case is a write elsewhere in the workspace, which that writer can do directly. That is no privilege gain.

**G anchors** (assembled G plan, "Anchors K2 must keep"):
- **`runner.js`.** K2's eight edits touch none of these blocks:
  - R1 `renderNow`;
  - R2, the frame callback;
  - R3, the `finish` head: the exit code goes after the audio reset, two lines before `wb:exit`;
  - R4, `showCanvas(false)` in `start`;
  - R5, the `gfxDevice` line: `store` goes on its own line after `gamepads`;
  - R6 and R7 in `boot`.

  Every block stays contiguous, and none is duplicated.
- **Names and fields.** K2 keeps the names `run`, `r.host`, `r.input`, `r.ended`, `cancelFrame`, `showGraphics`, `finish(r, info)`, `errorText`, `DETAIL_MAX` and `env.frame`. It does not use `r.qbShown`; its new run fields are `storeChanges` and `storeAt`.
- **`test-runner-unit.mjs`.**
  - T1 (`…'wb:audio-blocked', 'wb:exit']);` + `});`) is untouched. K2's checks are inserted before the line-budget check, so G1's check later lands between T1 and K2's checks.
  - The helpers `fakeEnv`, `fakeInstantiate`, `runMsg`, `fireFrames`, `key` and `types` are unchanged.
  - G1's check finds `wb:exit` by type. A QB program without a store posts no `wb:store`.

**Placeholder scan.** There are no TBDs, no "similar to" and no path-less expansions. Every Old text is copied from the current file:
- `runner.js` lines 32, 78-80, 94-95, 257-259, 270-271, 311-312, 453-454 and 465-466;
- `wasbas-run.js` lines 7, 30, 47-49, 95-98, 120-124, 143, 242-246, 259 and 335-344;
- `wasbas.js` lines 179 and 396-398;
- `desktop_wasbas_registration_test.go` line 418;
- `en.json` and `de.json` line 90;
- `test-runner-unit.mjs` lines 242 and 824;
- `wasbas_handlers.go` lines 5-8 and 79.

Each is unique in its file. No backslash-u appears in Go or JS (Go uses `"\x5c"`, and the code point comes from `rune(0x1D11E)`). Go is gofmt-aligned, with tabs. No new file is over 800 lines (`wasbas_save.go` is about 230). Only the standard library is added.

**Type consistency.** Each name is the same in code, tests and the other parts:
- **K1:** `wasbasSavePath`, `wasbasSaveLimit`, `wasbasStoreBody{Version, host.Store}`, `host.StoreVersion`, `host.StoreMaxUnits`;
- **runner:** `STORE_POST_MS`, `postStore(r, force)`, `r.storeChanges`, `r.storeAt`, `host.storage.{changes, snapshot, closeAll}` (J.8);
- **IDE:** `SAVE_URL`, `isStore`, `loadStore`, `keepStore`, `saveStores`, `reportStoreError`, the `onStoreError` option;
- **i18n:** the key `wasbas.run.store_failed`.

`wb:store` is `{type, runId, store: {version: 1, data, files}}` in both the runner and the IDE.

**Known limits** (for L3 to document in `documentation/wasbas.md` and the differences appendix):
- **Last changes can be lost.** Changes made after the last `wb:store` post (at most 500 ms of them) are lost when the runner page is replaced: the Stop fallback for a Release loop that never yields, closing the WasBas window during a run, or a new `wb:run` that drops an old run.
- **Lone surrogates.** A lone surrogate in store text becomes U+FFFD on the server (Go JSON).
- **A damaged `store.json`** answers 409. Runs of that project then start empty, are not saved, and show the hint until the file is fixed or deleted.
- **Linked folder.** When `.wasbas` is a link, GET gives the empty store and PUT answers 404, with the hint.
- **Stale temporary files.** A crash during a write can leave a `.store-*.tmp` in the save folder. It is ignored.
- **No bytes for `.wasbas`.** The IDE's project loader skips dot folders (`wasbas-project.js` `hidden`), so `.wasbas` never enters a build or the file list.

**Items for L3.**
- The route: `GET/PUT /api/wasbas/save?root=`, its answers (CR-K1), and the read and write gates (CR-K2).
- The file `<project>/.wasbas/save/store.json`.
- The console hint `wasbas.run.store_failed`.
- The known limits above.

**Manual IDE acceptance check (§2 exit 5).** Run this on a local scratch AuraGo with the virtual desktop on, after batch 11.
1. **Counter.** Create a project and paste the body of the J2 corpus program `io_save_data.bas`, or any program that reads `LoadData("count")`, adds one, saves it with `SaveData` and prints it. Run it twice: the count goes up. `WasBas/<project>/.wasbas/save/store.json` exists, holds the `count` entry and, on Linux, has mode 0600.
2. **Reopen.** Close the WasBas window, open the project again and run: the count continues.
3. **QB file.** In a QB program (model: `qb_file_append.bas`), a line appended with `OPEN … FOR APPEND`, `PRINT #` and `CLOSE` is still there on the next run (read back with `LINE INPUT #`).
4. **Stop.** Stop a program that saves in a loop with Shift+F5. The value from the last half second survives the next run.
5. **Examples.** An example from the Examples gallery runs without the hint, and no `.wasbas` folder appears.
6. **Read-only.** Set the desktop read-only and run a saving program. The console shows "The program's saved data could not be loaded or saved" exactly once, and the program still runs.
7. **Reset.** Delete `store.json`; the next run starts from an empty store.
