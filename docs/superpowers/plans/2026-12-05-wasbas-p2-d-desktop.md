# WasBas P2 — Part D: Desktop app shell, registration, i18n, browser smoke test

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the WasBas IDE as a lazy desktop app:
- a BuiltinApps row, an app-owned logo, desktop names in 16 languages;
- 16 `ui/lang/wasbas` locale files that hold Part D's own keys, the frozen C/F keys (Part 0 §10), all 81 diagnostic templates and every runtime error text;
- a token-only stylesheet;
- three IDE modules (projects, console panel, examples panel) and the composition root `window.WasBasApp`;
- registration in the four desktop core files, plus the `.bas` file association (P2-28) and a rebuilt `main.bundle.js`;
- the browser smoke test `TestWasBasAppBrowser`, which proves exit criterion 1 against the real server handlers.

**Architecture:**
- The app is a set of classic scripts under `ui/js/desktop/apps/wasbas/`. Each attaches a factory to `window.WasBasIDE` inside an IIFE with `'use strict'`. The module loader loads them in a fixed order with the composition root last.
- The root `wasbas.js` builds the layout and wires five collaborators:
  - Part F's editor (`WasBasIDE.createEditor`) and Part C's runner (`WasBasIDE.createRunner`), whose contracts are in Part 0 §8.1 and §6.4;
  - Part D's projects (`createProjects`), console (`createConsole`) and examples (`createExamples`) modules, per §8.2–§8.4.
- Workspace I/O goes only through `ctx.api` and the desktop file endpoints.
- The root consumes the accepted Part C amendment to §6.4: the `onShortcut` and `onBuild` callbacks, plus `info.message` on `onExit`.
- The routing branch hands the root `{ esc, t, api, readonly, notify, lang, isActive, setWindowBeforeClose, openApp, confirmDialog, promptDialog, updateWindowContext }`.
- Session restore reopens the last project through `context.path` (P2-12).

**Tech Stack:**
- Go 1.27.4, module `aurago`, standard library only, for the tests and the BuiltinApps row;
- vanilla classic-script JS and CSS that uses only desktop tokens;
- Node ≥ 22 for the projects unit check;
- go-rod for the gated browser smoke test.

**Files:**
- Modify `internal/desktop/types.go`: one BuiltinApps row, `wasbas`.
- Modify `internal/desktop/service_media.go`: `.bas` joins the text extensions of `isDesktopTextReadable` (P2-28).
- Create `internal/desktop/wasbas_app_test.go`: manifest and logo guard.
- Create `ui/img/desktop-icons/wasbas.svg`: app-owned 64×64 logo.
- Modify `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`: `desktop.app_wasbas` = `WasBas`.
- Create `ui/lang/wasbas/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`: all `wasbas.*` keys. EN and DE are complete; the other 14 are byte copies of EN.
- Create `ui/desktop_wasbas_i18n_test.go`: the §10 i18n guard.
- Create `ui/css/desktop-app-wasbas.css`: IDE stylesheet with `.wb-` selectors, `--vd-mat-*` tokens with fallbacks, and a reduced-motion gate.
- Create `ui/desktop_wasbas_registration_test.go`:
  - D3 creates it with the stylesheet guard;
  - D7 adds the core registration guard;
  - D8 adds the root and literal-key guard.
- Create `ui/js/desktop/apps/wasbas/wasbas-project.js`: `WasBasIDE.createProjects` (§8.3).
- Create `scripts/wasbas/test-desktop-projects.mjs`: Node unit check of the projects module against a fake desktop API.
- Create `ui/js/desktop/apps/wasbas/wasbas-console.js`: `WasBasIDE.createConsole` (§8.2).
- Create `ui/js/desktop/apps/wasbas/wasbas-examples.js`: `WasBasIDE.createExamples` (§8.4).
- Modify `ui/js/desktop/core/module-loader.js`: the `DESKTOP_APP_ASSETS` entry and `APP_I18N_SECTIONS`.
- Modify `ui/js/desktop/core/desktop-foundation.js`: `appGlobalName` (`WasBasApp`) and `extensionIconKeys` (`bas: 'code'`).
- Modify `ui/js/desktop/core/menus-and-routing.js`: the `renderAppContent` branch.
- Modify `ui/js/desktop/core/window-shell-runtime.js`: size preset, minimum size, and the `openApp` reuse branch.
- Modify `ui/js/desktop/core/session-runtime.js`: `defaultAppForExtension` fallback `bas` → `wasbas` (change request 1).
- Modify `ui/js/desktop/core/file-associations-runtime.js`: the "Open with" candidates for `.bas` (change request 1).
- Modify `ui/js/desktop/apps/editor-filemenu.js`: the file manager's open chain for `.bas` (change request 1).
- Modify `ui/js/desktop/bundles/main.bundle.js`: rebuilt by `npm run build:ui`.
- Create `ui/js/desktop/apps/wasbas/wasbas.js`: `window.WasBasApp = { render, dispose, open }` (§8.5).
- Create `internal/server/wasbas_app_browser_test.go`: `TestWasBasAppBrowser`, exit criterion 1 (P2-11).
---

## Part 0 change requests

1. **P2-28 needs three more main-bundle files.** The desktop has no single extension map in `window-shell-runtime.js`. A `.bas` file reaches an app in three places, and Part D modifies all three:
   - **`session-runtime.js` `defaultAppForExtension`.** Desktop icons, Spotlight, recent files and the file manager's `openDesktopFileEntry` all consult the saved default app first. The built-in fallback becomes `normalized === 'lyl' ? 'layerling' : normalized === 'bas' ? 'wasbas' : ''`. A user's own `files.default_apps` entry still wins.
   - **`editor-filemenu.js` (the Files window's `openFile` callback).** This chain does not consult defaults for most types. It gains a `.bas` line that opens `defaultAppForExtension('bas') || 'wasbas'`.
   - **`file-associations-runtime.js` `resolveCandidates`.** The "Open with" list for `.bas` becomes WasBas, Code Studio, Editor.

   All three files are `desktopMainParts`, so their text lands in `main.bundle.js`.
   - **Guard.** The P2-27 guard of task D7 therefore covers every `desktopMainParts` file, `scripts/build-ui-bundles.js` and `main.bundle.js`. That is a superset of the five P2-27 files, because a foreign uncommitted edit in any input would be baked into the bundle we commit.
   - **Reuse.** The reuse branch in `openApp` forwards `context.path` to `WasBasApp.open(windowId, {path})`.
2. **The routing context gains `updateWindowContext(windowId, patch)`.** It uses the same arrow as the homedash and meshcore branches: `updateWindowContext(winId, patch); scheduleSessionPersist();`. The root stores the open project as `context.path`, so a restored window reopens it (P2-12). §8.5's ctx list grows by this one member.
3. **Frozen IDE script order and a call-time rule.**
   - The loader entry lists `wasbas-lang.js, wasbas-editor.js, wasbas-check.js, wasbas-run.js, wasbas-project.js, wasbas-console.js, wasbas-examples.js, wasbas.js`.
   - No module may read another module's `WasBasIDE` export while its own script is being evaluated, only when a factory or function runs. So Parts C, D and F do not depend on each other's position in the list.
4. **`desktop.app_wasbas` moves into task D1**, together with the BuiltinApps row. `TestDesktopBuiltinAppNamesExistInAllLanguages` fails for a row without a name in all 16 desktop files.
5. **Part D also creates `scripts/wasbas/test-desktop-projects.mjs`.** It is a Node unit check of `wasbas-project.js` against a fake desktop API. It runs on its own (`node scripts/wasbas/test-desktop-projects.mjs`) and is not wired into `scripts/test-wasbas.mjs`, so that file keeps its two editors (C and E).
6. **Clarification for Parts C and F: `getFiles().entry` is always `""`.**
   - Part 0 §4.6 says `entry ""` keeps the resolved entry. The P1 rule resolves `wasbas.json`'s entry, else `src/main.bas`, else `main.bas`, else the only `.bas` file.
   - So a manifest that names a missing file reports WB6004 instead of the HTTP 400 `bad request` that an explicit wrong entry would give.
   - Parts C and F pass the value through unchanged. Runner `run({files, entry: "", profile})` follows the same rule.
7. **Additive, Part-D-internal fields on the §8.3 projects object:**
   - `open()` also returns `truncated` (true when more than 200 `.bas` files exist);
   - `save()` and `createFile()` also return `path`, the path the server reports, which differs after a "keep both" decision in the desktop's conflict dialog;
   - the object gains `freeName(base)` (the first unused folder name under `WasBas/`);
   - the module also publishes `WasBasIDE.projectUtil` (path and name helpers).
8. **The 14 copy locales are made with one `cp` loop, not 14 full `File:` blocks.** Each copy would be about 14 KB. `ui/desktop_wasbas_i18n_test.go` asserts byte equality with `en.json`, so a wrong copy fails the test.
9. **Cleanliness guard on D1's inputs.** `internal/desktop/types.go` and the 16 `ui/lang/desktop/*.json` files get the same `git diff --quiet` guard as P2-27 before D1 edits them. The commit helper commits whole files, and those files had foreign uncommitted edits on 2026-12-05.

**Task split and batches.** The tasks are D1–D9 as in Part 0 §13, without renumbering:

| Batch | Tasks |
|---|---|
| 1 | D1 |
| 2 | D2, D3 |
| 3 | D4, D5, D6 |
| 4 | D7, D8 |
| 5 | D9 |

D3 creates `ui/desktop_wasbas_registration_test.go`. D7 and D8 each append one test function to it.

### Task D1: BuiltinApps row, logo and desktop app names

**Files:**
- Modify: `internal/desktop/types.go`
- Modify: `internal/desktop/service_media.go` (`.bas` is read as text, P2-28)
- Create: `ui/img/desktop-icons/wasbas.svg`
- Modify: `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`
- Test: `internal/desktop/wasbas_app_test.go`

- [ ] **Step 1: Check that the shared inputs are clean**

```bash
git diff --quiet -- internal/desktop/types.go internal/desktop/service_media.go ui/lang/desktop/ && echo CLEAN || echo BLOCKED
```
Expected: `CLEAN`. On `BLOCKED`, stop and report "D1 BLOCKED: foreign uncommitted changes in types.go, service_media.go or ui/lang/desktop", with `git diff --stat -- internal/desktop/types.go internal/desktop/service_media.go ui/lang/desktop/`.

- [ ] **Step 2: Write the failing desktop test**

File: `internal/desktop/wasbas_app_test.go`
```go
package desktop

import (
	"context"
	"os"
	"strings"
	"testing"
)

// WasBas, the BASIC IDE, is a plain builtin developer app like ECalc: no capability gate, always listed, permanent. Its
// icon is app-owned artwork (logo_path), so it needs no entry in the themed icon sets.
func TestBuiltinWasBasAppIsAnAlwaysVisibleDeveloperApp(t *testing.T) {
	app := testFindApp(t, BuiltinApps(), "wasbas")
	if app.Entry != "builtin://wasbas" || app.Name != "WasBas" || app.Version != "1.0.0" || app.Category != "dev" || app.Runtime != BuiltinRuntime {
		t.Fatalf("wasbas manifest = %+v", app)
	}
	if strings.TrimSpace(app.Description) == "" {
		t.Fatal("wasbas needs a description for the start menu and the store")
	}
	if app.Icon != "wasbas" || app.Metadata["logo_path"] != "/img/desktop-icons/wasbas.svg" {
		t.Fatalf("wasbas icon = %q, metadata = %v; want the app-owned logo /img/desktop-icons/wasbas.svg", app.Icon, app.Metadata)
	}
	if len(app.Requires) != 0 {
		t.Fatalf("wasbas must not require a capability, requires = %v", app.Requires)
	}
	if !app.Builtin || !app.StartVisible || !app.DockVisible || app.Deletable || app.Internal {
		t.Fatalf("wasbas must be a visible, permanent builtin: %+v", app)
	}
	if got := FilterAvailableApps([]AppManifest{app}, staticCapabilities{}); len(got) != 1 {
		t.Fatalf("wasbas must show without any capability: %+v", got)
	}
}

// The logo is a small, self-contained 64x64 SVG: no script, no external reference.
func TestWasBasLogoIsSelfContained(t *testing.T) {
	raw, err := os.ReadFile("../../ui/img/desktop-icons/wasbas.svg")
	if err != nil {
		t.Fatalf("read the WasBas logo: %v", err)
	}
	icon := string(raw)
	if len(icon) >= 8192 {
		t.Errorf("the logo is %d bytes, want less than 8192", len(icon))
	}
	if !strings.HasPrefix(icon, "<svg ") || !strings.Contains(icon, `viewBox="0 0 64 64"`) {
		t.Errorf("the logo must start with <svg and use viewBox 0 0 64 64: %.120s", icon)
	}
	stripped := strings.Replace(icon, `xmlns="http://www.w3.org/2000/svg"`, "", 1)
	for _, bad := range []string{"<script", "href", "<image", "<foreignObject", "http"} {
		if strings.Contains(stripped, bad) {
			t.Errorf("the logo must not contain %q (only the SVG namespace may mention http)", bad)
		}
	}
}

// A .bas file is plain text (P2-28): the desktop file route reads it like a .go or .py file, so the IDE can open the
// projects it creates and save them with a version.
func TestWasBasSourceFilesAreReadAsText(t *testing.T) {
	svc := testService(t)
	ctx := context.Background()
	path := "WasBas/Hello/src/main.bas"
	want := "' Hello\nPrint \"Hello, WasBas!\"\n"
	if _, err := svc.WriteFileBytesConditional(ctx, path, []byte(want), SourceUser, CheckNoteVersion("", true)); err != nil {
		t.Fatalf("create %s: %v", path, err)
	}
	got, entry, err := svc.ReadFile(ctx, path)
	if err != nil {
		t.Fatalf("read %s: %v", path, err)
	}
	if got != want || entry.Name != "main.bas" {
		t.Fatalf("read %s = %q (entry %q), want %q", path, got, entry.Name, want)
	}
	if !isDesktopTextReadable("OLD.BAS") {
		t.Fatal("an upper-case .BAS name is not text-readable")
	}
}
```

- [ ] **Step 3: Run it and watch it fail**

```bash
go test ./internal/desktop -run '(?i)wasbas' -count=1
```
Expected: FAIL with `app "wasbas" not found in [...]` and `read the WasBas logo: open ../../ui/img/desktop-icons/wasbas.svg: ...`, and `read WasBas/Hello/src/main.bas: desktop file is binary; use ReadFileBytes or download`.

- [ ] **Step 4: Impact analysis for BuiltinApps and isDesktopTextReadable**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "BuiltinApps" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "isDesktopTextReadable" --direction upstream --repo .
```
Expected:
- The callers are `desktop.Service` (bootstrap, findApp), the server's disabled-desktop bootstrap and many tests. The change adds one row, so the expected risk is LOW or MEDIUM.
- For `BuiltinApps`, on HIGH or CRITICAL, stop and report the callers and the risk before editing.
- On UNKNOWN, confirm with a text search for `BuiltinApps()` that only those call sites exist, then go on.
- `isDesktopTextReadable` reports HIGH (measured 2026-12-05): its one direct caller is `Service.ReadFile`, a hub used by 4 modules. The edit only adds `.bas` to the list of text extensions, and Part 0 §8.6 acknowledges this HIGH. Report the callers and the risk, then go on. CRITICAL, or a direct caller other than `ReadFile`: stop and report.

- [ ] **Step 5: Add the BuiltinApps row after ECalc and read `.bas` as text**

Edit: `internal/desktop/types.go`
Old:
```go
		{ID: "ecalc", Name: "ECalc", Version: "1.0.0", Icon: "ecalc", Entry: "builtin://ecalc", Runtime: BuiltinRuntime, Category: "dev", Description: "Electronics formula collection: interactive calculators with schematics, live results and standard resistor values.", Metadata: map[string]string{"logo_path": "/img/desktop-icons/ecalc.svg"}},
```
New:
```go
		{ID: "ecalc", Name: "ECalc", Version: "1.0.0", Icon: "ecalc", Entry: "builtin://ecalc", Runtime: BuiltinRuntime, Category: "dev", Description: "Electronics formula collection: interactive calculators with schematics, live results and standard resistor values.", Metadata: map[string]string{"logo_path": "/img/desktop-icons/ecalc.svg"}},
		{ID: "wasbas", Name: "WasBas", Version: "1.0.0", Icon: "wasbas", Entry: "builtin://wasbas", Runtime: BuiltinRuntime, Category: "dev", Description: "BASIC IDE: write, check and run QBasic-style programs compiled to WebAssembly, with projects in the workspace and ten demo programs.", Metadata: map[string]string{"logo_path": "/img/desktop-icons/wasbas.svg"}},
```

Edit: `internal/desktop/service_media.go`
Old:
```go
	case ".md", ".log", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".conf", ".csv", ".html", ".htm", ".css", ".js", ".mjs", ".ts", ".tsx", ".jsx", ".go", ".py", ".sh", ".ps1", ".sql", ".svg", ".aurasynth":
```
New:
```go
	case ".md", ".log", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".conf", ".csv", ".html", ".htm", ".css", ".js", ".mjs", ".ts", ".tsx", ".jsx", ".go", ".py", ".sh", ".ps1", ".sql", ".svg", ".aurasynth", ".bas":
```

- [ ] **Step 6: Create the logo**

File: `ui/img/desktop-icons/wasbas.svg`
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="WasBas">
  <defs>
    <linearGradient id="wbFrame" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#eef1f8"/>
      <stop offset="1" stop-color="#b8c0d4"/>
    </linearGradient>
    <linearGradient id="wbScreen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2f45d8"/>
      <stop offset="1" stop-color="#18208f"/>
    </linearGradient>
    <linearGradient id="wbChip" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8a73ff"/>
      <stop offset="1" stop-color="#5a3fe0"/>
    </linearGradient>
  </defs>
  <path d="M26 47h12l2.5 8h-17z" fill="#8f98b0"/>
  <rect x="17" y="54" width="30" height="4" rx="2" fill="#737c95"/>
  <rect x="4" y="6" width="56" height="42" rx="7" fill="url(#wbFrame)"/>
  <rect x="4.5" y="6.5" width="55" height="41" rx="6.5" fill="none" stroke="#5b6480" stroke-opacity=".35"/>
  <rect x="9" y="11" width="46" height="32" rx="3" fill="url(#wbScreen)"/>
  <rect x="9" y="11" width="46" height="4" rx="2" fill="#ffffff" fill-opacity=".14"/>
  <path d="M14 21h4M14 27h4M14 33h4" stroke="#ffd447" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M22 21h15M22 27h20M22 33h8" stroke="#e9edff" stroke-width="2.6" stroke-linecap="round"/>
  <rect x="32" y="31.2" width="5" height="3.6" rx=".6" fill="#7df0ff"/>
  <rect x="40" y="34" width="20" height="20" rx="5" fill="url(#wbChip)"/>
  <path d="M47 39.5v9l7.5-4.5z" fill="#ffffff"/>
</svg>
```

- [ ] **Step 7: Add the app name to the 16 desktop locale files**

Edit: `ui/lang/desktop/cs.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/da.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/de.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/el.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/en.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/es.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/fr.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/hi.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/it.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/ja.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/nl.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/no.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/pl.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/pt.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/sv.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

Edit: `ui/lang/desktop/zh.json`
Old:
```json
  "desktop.app_ecalc": "ECalc",
```
New:
```json
  "desktop.app_ecalc": "ECalc",
  "desktop.app_wasbas": "WasBas",
```

- [ ] **Step 8: Run the desktop and name tests**

```bash
go test ./internal/desktop -run '(?i)(wasbas|BuiltinAppsCarryStartMenuCategories)' -count=1
go test ./internal/desktopstore -run 'TestStoreCatalogEntriesCarryStartMenuCategories' -count=1
go test ./ui -run '(?i)(DesktopBuiltinAppNamesExistInAllLanguages|Translations_AllJSONFilesParse)' -count=1
gofmt -l internal/desktop/types.go internal/desktop/service_media.go internal/desktop/wasbas_app_test.go
```
Expected: three `ok` lines and no `gofmt` output.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): register the WasBas desktop app with logo and app names" -- internal/desktop/types.go internal/desktop/service_media.go internal/desktop/wasbas_app_test.go ui/img/desktop-icons/wasbas.svg ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json
```
Expected:
- detect-changes lists only `BuiltinApps` in `types.go`, `isDesktopTextReadable` in `service_media.go` and the new files. If it reports `partial: true` or `truncated: true`, re-run it.
- The helper prints the new commit with 21 files.

### Task D2: WasBas locale files and the i18n guard

**Files:**
- Create: `ui/lang/wasbas/en.json`, `ui/lang/wasbas/de.json`
- Create (copies of `en.json`): `ui/lang/wasbas/{cs,da,el,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`
- Test: `ui/desktop_wasbas_i18n_test.go`

- [ ] **Step 1: Write the failing i18n test**

File: `ui/desktop_wasbas_i18n_test.go`
```go
package ui

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
)

// The WasBas translations (Part 0 P2-7 and section 10) live in one folder, ui/lang/wasbas, with 16 locales. English and
// German are complete; the other 14 locales are byte copies of en.json in P2. Diagnostics mirror the Go catalog and
// runtime errors the Go runtime table, so the IDE can localize what the server reports in English.

var wasbasLocales = []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}

// wasbasFrozenText is Part 0 section 10: the keys Parts C and F use, with their exact English and German text.
var wasbasFrozenText = map[string][2]string{
	"wasbas.run.building":          {"Building…", "Wird übersetzt…"},
	"wasbas.run.running":           {"Running", "Läuft"},
	"wasbas.run.input":             {"Waiting for input", "Wartet auf Eingabe"},
	"wasbas.run.sleeping":          {"Sleeping", "Pausiert"},
	"wasbas.run.waiting_key":       {"Press a key", "Taste drücken"},
	"wasbas.run.idle":              {"Ready", "Bereit"},
	"wasbas.run.done":              {"Program finished (exit code {code})", "Programm beendet (Exit-Code {code})"},
	"wasbas.run.stopped":           {"Program stopped", "Programm angehalten"},
	"wasbas.run.replaced":          {"The runner did not respond and was restarted", "Der Runner reagierte nicht und wurde neu gestartet"},
	"wasbas.run.error":             {"Runtime error {number}: {message} (line {line})", "Laufzeitfehler {number}: {message} (Zeile {line})"},
	"wasbas.run.trap":              {"The program crashed: {detail}", "Das Programm ist abgestürzt: {detail}"},
	"wasbas.run.build_failed":      {"Build failed with {count} errors", "Übersetzung mit {count} Fehlern gescheitert"},
	"wasbas.run.ready_timeout":     {"The runner did not start", "Der Runner ist nicht gestartet"},
	"wasbas.run.network_error":     {"The server could not be reached", "Der Server ist nicht erreichbar"},
	"wasbas.editor.checking":       {"Checking…", "Prüfe…"},
	"wasbas.editor.problems":       {"{count} problems", "{count} Probleme"},
	"wasbas.editor.no_definition":  {"No definition found", "Keine Definition gefunden"},
	"wasbas.editor.format_failed":  {"Fix the syntax errors before formatting", "Vor dem Formatieren die Syntaxfehler beheben"},
	"wasbas.editor.formatted":      {"Formatted", "Formatiert"},
	"wasbas.editor.kind_keyword":   {"keyword", "Schlüsselwort"},
	"wasbas.editor.kind_type":      {"type", "Typ"},
	"wasbas.editor.kind_builtin":   {"builtin", "eingebaut"},
	"wasbas.editor.kind_variable":  {"variable", "Variable"},
	"wasbas.editor.kind_constant":  {"constant", "Konstante"},
	"wasbas.editor.kind_parameter": {"parameter", "Parameter"},
	"wasbas.editor.kind_sub":       {"sub", "Sub"},
	"wasbas.editor.kind_function":  {"function", "Function"},
	"wasbas.editor.kind_field":     {"field", "Feld"},
	"wasbas.editor.kind_label":     {"label", "Sprungmarke"},
	"wasbas.editor.parameters":     {"Parameters", "Parameter"},
	"wasbas.editor.returns":        {"Returns {type}", "Gibt {type} zurück"},
	"wasbas.editor.example":        {"Example", "Beispiel"},
	"wasbas.editor.load_failed":    {"The editor could not be loaded", "Der Editor konnte nicht geladen werden"},
}

var wasbasPlaceholderRE = regexp.MustCompile(`\{[A-Za-z0-9_]+\}`)

func wasbasLangFile(t *testing.T, dir, locale string) ([]byte, map[string]string) {
	t.Helper()
	path := filepath.Join("lang", dir, locale+".json")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read %s: %v", path, err)
	}
	values := map[string]string{}
	if err := json.Unmarshal(raw, &values); err != nil {
		t.Fatalf("parse %s: %v", path, err)
	}
	return raw, values
}

// wasbasPlaceholders returns the sorted set of {name} placeholders of text, joined by commas.
func wasbasPlaceholders(text string) string {
	set := map[string]bool{}
	for _, p := range wasbasPlaceholderRE.FindAllString(text, -1) {
		set[p] = true
	}
	names := make([]string, 0, len(set))
	for p := range set {
		names = append(names, p)
	}
	sort.Strings(names)
	return strings.Join(names, ",")
}

func TestWasBasTranslations(t *testing.T) {
	t.Parallel()
	enRaw, en := wasbasLangFile(t, "wasbas", "en")
	_, de := wasbasLangFile(t, "wasbas", "de")

	for _, locale := range wasbasLocales {
		raw, _ := wasbasLangFile(t, "wasbas", locale)
		if locale != "en" && locale != "de" && !bytes.Equal(raw, enRaw) {
			t.Errorf("lang/wasbas/%s.json must be a byte copy of en.json in P2", locale)
		}
	}

	for key, value := range en {
		if !strings.HasPrefix(key, "wasbas.") {
			t.Errorf("en.json: key %q is outside the wasbas section", key)
		}
		if strings.TrimSpace(value) == "" {
			t.Errorf("en.json: %s is empty", key)
		}
		other, ok := de[key]
		if !ok || strings.TrimSpace(other) == "" {
			t.Errorf("de.json lacks %s", key)
			continue
		}
		if wasbasPlaceholders(value) != wasbasPlaceholders(other) {
			t.Errorf("%s: placeholders differ, en %q, de %q", key, value, other)
		}
	}
	for key := range de {
		if _, ok := en[key]; !ok {
			t.Errorf("de.json has %s, which en.json lacks", key)
		}
	}

	for key, want := range wasbasFrozenText {
		if en[key] != want[0] {
			t.Errorf("en.json %s = %q, want the frozen text %q (Part 0 section 10)", key, en[key], want[0])
		}
		if de[key] != want[1] {
			t.Errorf("de.json %s = %q, want the frozen text %q (Part 0 section 10)", key, de[key], want[1])
		}
	}

	if _, ok := diag.Lookup("WB5008"); !ok {
		t.Fatal("the Go catalog has no WB5008 (P2-3): Part A task A3 must land before this test")
	}
	codes := map[string]bool{}
	for _, entry := range diag.Catalog {
		key := "wasbas.diag." + string(entry.Code)
		codes[key] = true
		looked, ok := diag.Lookup(entry.Code)
		if !ok {
			t.Errorf("diag.Lookup(%s) failed", entry.Code)
			continue
		}
		if en[key] != looked.Template {
			t.Errorf("en.json %s = %q, want the catalog template %q", key, en[key], looked.Template)
		}
	}
	runtimeKeys := map[string]bool{}
	for n := 0; n <= 255; n++ {
		message := diag.RuntimeMessage(n)
		if message == "Runtime error "+strconv.Itoa(n) {
			continue
		}
		key := "wasbas.rt." + strconv.Itoa(n)
		runtimeKeys[key] = true
		if en[key] != message {
			t.Errorf("en.json %s = %q, want the runtime text %q", key, en[key], message)
		}
	}
	if len(runtimeKeys) == 0 {
		t.Fatal("diag.RuntimeMessage knows no error number: the scan is broken")
	}
	for key := range en {
		if strings.HasPrefix(key, "wasbas.diag.") && !codes[key] {
			t.Errorf("en.json has %s, which is no catalog code", key)
		}
		if strings.HasPrefix(key, "wasbas.rt.") && !runtimeKeys[key] {
			t.Errorf("en.json has %s, which diag.RuntimeMessage does not know", key)
		}
	}

	for _, locale := range wasbasLocales {
		_, values := wasbasLangFile(t, "desktop", locale)
		if values["desktop.app_wasbas"] != "WasBas" {
			t.Errorf("lang/desktop/%s.json: desktop.app_wasbas = %q, want WasBas", locale, values["desktop.app_wasbas"])
		}
	}
}
```

- [ ] **Step 2: Run it and watch it fail**

```bash
go test ./ui -run 'TestWasBasTranslations' -count=1
```
Expected: FAIL with `read lang/wasbas/en.json: open lang/wasbas/en.json: The system cannot find the path specified.` (or `no such file or directory`).

- [ ] **Step 3: Create the English file**

File: `ui/lang/wasbas/en.json`
```json
{
  "wasbas.app.title": "WasBas",
  "wasbas.app.loading": "Loading WasBas…",
  "wasbas.app.no_project": "Open a project or an example on the left, or create a new project.",
  "wasbas.app.readonly": "The workspace is read-only: programs run, but changes cannot be saved.",
  "wasbas.app.unsaved_title": "Unsaved changes",
  "wasbas.app.unsaved_message": "Close WasBas and discard the unsaved changes?",
  "wasbas.app.switch_unsaved": "Open another project and discard the unsaved changes?",
  "wasbas.app.saved": "Saved",
  "wasbas.app.save_failed": "Saving failed: {error}",
  "wasbas.app.saved_copy": "The file was changed elsewhere, so your version was saved as {path}",
  "wasbas.app.open_failed": "{path} could not be opened: {error}",
  "wasbas.app.run_failed": "The program could not be started: {error}",
  "wasbas.app.single_file": "{name} (single file)",
  "wasbas.app.preview": "{name} (preview, read-only)",
  "wasbas.app.cursor": "Ln {line}, Col {col}",
  "wasbas.app.unsaved_tab": "{path} (unsaved)",
  "wasbas.toolbar.run": "Run",
  "wasbas.toolbar.run_title": "Run the program (F5)",
  "wasbas.toolbar.stop": "Stop",
  "wasbas.toolbar.stop_title": "Stop the program (Shift+F5)",
  "wasbas.toolbar.restart": "Restart",
  "wasbas.toolbar.restart_title": "Stop the program and run it again",
  "wasbas.toolbar.profile": "Build profile",
  "wasbas.toolbar.profile_debug": "Debug",
  "wasbas.toolbar.profile_ide": "IDE",
  "wasbas.toolbar.profile_release": "Release",
  "wasbas.toolbar.format": "Format",
  "wasbas.toolbar.format_title": "Format the current file (Shift+Alt+F)",
  "wasbas.toolbar.save": "Save",
  "wasbas.toolbar.save_title": "Save all changed files (Ctrl+S)",
  "wasbas.toolbar.fullscreen": "Full screen",
  "wasbas.toolbar.fullscreen_title": "Show the running program in full screen",
  "wasbas.project.heading": "Projects",
  "wasbas.project.new": "New project",
  "wasbas.project.new_prompt": "Name of the new project",
  "wasbas.project.default_name": "My program",
  "wasbas.project.bad_name": "A project name starts with a letter or digit and uses letters, digits, spaces, dots, dashes or underscores (at most 64 characters, no dot or space at the end).",
  "wasbas.project.exists": "A project named {name} already exists.",
  "wasbas.project.created": "Project {name} created",
  "wasbas.project.empty": "No projects yet",
  "wasbas.project.new_file": "New file",
  "wasbas.project.new_file_prompt": "Path of the new file in the project, for example src/util.bas",
  "wasbas.project.file_exists": "{path} already exists.",
  "wasbas.project.bad_file": "A file path ends in .bas and uses letters, digits, spaces, dots, dashes or underscores, with / between folders.",
  "wasbas.project.file_created": "{path} created",
  "wasbas.project.too_many": "This project has more than {limit} .bas files; only the first {limit} are open.",
  "wasbas.examples.heading": "Examples",
  "wasbas.examples.loading": "Loading examples…",
  "wasbas.examples.empty": "No examples",
  "wasbas.examples.load_failed": "The examples could not be loaded.",
  "wasbas.examples.copied": "Example copied to {path}",
  "wasbas.examples.open_title": "Copy {title} into a new project",
  "wasbas.examples.preview_title": "Show {title} (read-only)",
  "wasbas.console.tab_console": "Console",
  "wasbas.console.tab_problems": "Problems",
  "wasbas.console.tab_output": "Output",
  "wasbas.console.no_problems": "No problems",
  "wasbas.console.clear": "Clear the console",
  "wasbas.console.no_build": "No build yet",
  "wasbas.console.build_ok": "Built {entry} with the {profile} profile: {total} bytes",
  "wasbas.console.build_sizes": "Code {code} bytes, data {data} bytes",
  "wasbas.console.build_modules": "Modules: {list}",
  "wasbas.console.build_imports": "Imports: {list}",
  "wasbas.console.none": "none",
  "wasbas.console.jump": "Go to line {line}",
  "wasbas.console.severity_error": "Error",
  "wasbas.console.severity_warning": "Warning",
  "wasbas.console.severity_info": "Information",
  "wasbas.console.severity_hint": "Hint",
  "wasbas.run.building": "Building…",
  "wasbas.run.running": "Running",
  "wasbas.run.input": "Waiting for input",
  "wasbas.run.sleeping": "Sleeping",
  "wasbas.run.waiting_key": "Press a key",
  "wasbas.run.idle": "Ready",
  "wasbas.run.done": "Program finished (exit code {code})",
  "wasbas.run.stopped": "Program stopped",
  "wasbas.run.replaced": "The runner did not respond and was restarted",
  "wasbas.run.error": "Runtime error {number}: {message} (line {line})",
  "wasbas.run.trap": "The program crashed: {detail}",
  "wasbas.run.build_failed": "Build failed with {count} errors",
  "wasbas.run.ready_timeout": "The runner did not start",
  "wasbas.run.network_error": "The server could not be reached",
  "wasbas.editor.checking": "Checking…",
  "wasbas.editor.problems": "{count} problems",
  "wasbas.editor.no_definition": "No definition found",
  "wasbas.editor.format_failed": "Fix the syntax errors before formatting",
  "wasbas.editor.formatted": "Formatted",
  "wasbas.editor.kind_keyword": "keyword",
  "wasbas.editor.kind_type": "type",
  "wasbas.editor.kind_builtin": "builtin",
  "wasbas.editor.kind_variable": "variable",
  "wasbas.editor.kind_constant": "constant",
  "wasbas.editor.kind_parameter": "parameter",
  "wasbas.editor.kind_sub": "sub",
  "wasbas.editor.kind_function": "function",
  "wasbas.editor.kind_field": "field",
  "wasbas.editor.kind_label": "label",
  "wasbas.editor.parameters": "Parameters",
  "wasbas.editor.returns": "Returns {type}",
  "wasbas.editor.example": "Example",
  "wasbas.editor.load_failed": "The editor could not be loaded",
  "wasbas.rt.3": "Return without GoSub",
  "wasbas.rt.4": "Out of DATA",
  "wasbas.rt.5": "Illegal function call",
  "wasbas.rt.6": "Overflow",
  "wasbas.rt.7": "Out of memory",
  "wasbas.rt.9": "Subscript out of range",
  "wasbas.rt.11": "Division by zero",
  "wasbas.rt.13": "Type mismatch",
  "wasbas.rt.28": "Out of stack space",
  "wasbas.rt.52": "Bad file name or number",
  "wasbas.rt.53": "File not found",
  "wasbas.rt.62": "Input past end of file",
  "wasbas.rt.91": "Object variable not set",
  "wasbas.diag.WB1001": "Invalid character '{char}'",
  "wasbas.diag.WB1002": "Unterminated string literal",
  "wasbas.diag.WB1003": "Malformed number literal '{text}'",
  "wasbas.diag.WB1004": "Number literal '{text}' does not fit in {type}",
  "wasbas.diag.WB1005": "Unterminated block comment",
  "wasbas.diag.WB1006": "Unknown metacommand '{name}'",
  "wasbas.diag.WB1007": "The line continuation '_' must be the last character on the line",
  "wasbas.diag.WB1010": "Expected {expected}, found {found}",
  "wasbas.diag.WB1011": "{found} cannot start a statement",
  "wasbas.diag.WB1012": "Expected end of statement, found {found}",
  "wasbas.diag.WB1013": "'{opener}' is missing its '{closer}'",
  "wasbas.diag.WB1014": "'{closer}' has no matching '{opener}'",
  "wasbas.diag.WB1015": "'Next {found}' does not match 'For {expected}'",
  "wasbas.diag.WB1016": "A Do loop cannot have a condition at both Do and Loop",
  "wasbas.diag.WB1017": "'Case Else' must be the last Case",
  "wasbas.diag.WB1018": "'{clause}' cannot follow 'Else'",
  "wasbas.diag.WB1019": "'{kind}' is not allowed inside a procedure",
  "wasbas.diag.WB1020": "'Exit {kind}' is not inside a {kind} block",
  "wasbas.diag.WB1021": "'Continue {kind}' is not inside a {kind} loop",
  "wasbas.diag.WB1022": "'Return' in a Sub cannot have a value",
  "wasbas.diag.WB1023": "'Return' in a Function needs a value",
  "wasbas.diag.WB1024": "'Return' is only allowed inside a Sub or Function",
  "wasbas.diag.WB1025": "Unknown option '{name}'",
  "wasbas.diag.WB1026": "Option statements must come before all other statements",
  "wasbas.diag.WB1027": "'{kind}' cannot be used in a single-line If",
  "wasbas.diag.WB1028": "'Case' is only allowed inside 'Select Case'",
  "wasbas.diag.WB1029": "TYPE field '{name}' needs 'As <type>'",
  "wasbas.diag.WB2001": "'{name}' is not declared",
  "wasbas.diag.WB2002": "'{name}' is already declared in this scope",
  "wasbas.diag.WB2003": "'{name}' cannot be assigned",
  "wasbas.diag.WB2004": "'{name}' is not a Sub or Function",
  "wasbas.diag.WB2005": "Sub '{name}' does not return a value",
  "wasbas.diag.WB2006": "Unknown type '{name}'",
  "wasbas.diag.WB2007": "Label '{name}' is not defined",
  "wasbas.diag.WB2008": "Label '{name}' is already defined",
  "wasbas.diag.WB2009": "'{name}' needs a type: add 'As <type>' or an initializer",
  "wasbas.diag.WB2010": "'{name}' expects {expected} argument(s) but got {got}",
  "wasbas.diag.WB2011": "No overload of '{name}' accepts ({args})",
  "wasbas.diag.WB2012": "Parameter '{name}' must be Optional because an earlier parameter is Optional",
  "wasbas.diag.WB2013": "Optional parameter '{name}' needs a constant default value",
  "wasbas.diag.WB2014": "{what} needs a variable, array element or field",
  "wasbas.diag.WB2015": "ByRef argument for '{param}' must have type {to}, found {from}",
  "wasbas.diag.WB2016": "'Static' is only allowed inside a Sub or Function",
  "wasbas.diag.WB2101": "Type mismatch: cannot convert {from} to {to}",
  "wasbas.diag.WB2102": "Operator '{op}' is not defined for {left} and {right}",
  "wasbas.diag.WB2103": "Operator '{op}' is not defined for {type}",
  "wasbas.diag.WB2104": "Type mismatch: cannot assign {from} to {to}",
  "wasbas.diag.WB2105": "Converting {from} to {to} may lose data; use {fn}",
  "wasbas.diag.WB2106": "A condition must be Boolean or numeric, found {type}",
  "wasbas.diag.WB2107": "'{name}' is not an array",
  "wasbas.diag.WB2108": "'{name}' has {expected} dimension(s) but {got} subscript(s) were given",
  "wasbas.diag.WB2109": "Array bounds of TYPE field '{name}' must be constant",
  "wasbas.diag.WB2110": "TYPE '{type}' has no field '{field}'",
  "wasbas.diag.WB2111": "'.' needs a TYPE value, found {type}",
  "wasbas.diag.WB2112": "A constant expression is required",
  "wasbas.diag.WB2113": "Constant value does not fit in {type}",
  "wasbas.diag.WB2114": "Division by zero in a constant expression",
  "wasbas.diag.WB2115": "The For loop variable must be a numeric variable",
  "wasbas.diag.WB2116": "'{name}' has fixed bounds and cannot be ReDim'd",
  "wasbas.diag.WB2117": "ReDim cannot change the number of dimensions of '{name}' from {from} to {to}",
  "wasbas.diag.WB2118": "TYPE '{name}' cannot contain itself",
  "wasbas.diag.WB3001": "Variable '{name}' is declared but never used",
  "wasbas.diag.WB3002": "Unreachable code",
  "wasbas.diag.WB3003": "Function '{name}' does not return a value on all code paths",
  "wasbas.diag.WB3101": "Implicit conversion from {from} to {to} rounds to the nearest even integer",
  "wasbas.diag.WB3204": "'{name}' is passed ByRef to '{proc}' and is also used there or passed twice; copy-in/copy-out may differ from QBasic",
  "wasbas.diag.WB4001": "'{feature}' is not supported in this version of WasBas",
  "wasbas.diag.WB5001": "Blocks are nested deeper than {limit}",
  "wasbas.diag.WB5002": "Expression is nested deeper than {limit}",
  "wasbas.diag.WB5003": "Source is larger than {limit} bytes",
  "wasbas.diag.WB5004": "Line {line} is longer than {limit} characters",
  "wasbas.diag.WB5005": "The project has more than {limit} files",
  "wasbas.diag.WB5006": "Compilation took longer than {limit} ms",
  "wasbas.diag.WB5007": "The compiled program is larger than {limit} bytes",
  "wasbas.diag.WB5008": "The compiler is busy; try again in a moment",
  "wasbas.diag.WB6002": "wasbas.json is invalid: {detail}",
  "wasbas.diag.WB6003": "wasbas.json: unknown field '{field}'",
  "wasbas.diag.WB6004": "Entry file '{path}' was not found",
  "wasbas.diag.WB9001": "Internal compiler error: {detail}. Please report this bug.",
  "wasbas.diag.WB9002": "Internal compiler error: IR verification failed after {pass}: {detail}. Please report this bug.",
  "wasbas.diag.WB9003": "Internal compiler error: wasm validation failed: {detail}. Please report this bug."
}
```

- [ ] **Step 4: Create the German file**

File: `ui/lang/wasbas/de.json`
```json
{
  "wasbas.app.title": "WasBas",
  "wasbas.app.loading": "WasBas wird geladen…",
  "wasbas.app.no_project": "Öffne links ein Projekt oder ein Beispiel, oder lege ein neues Projekt an.",
  "wasbas.app.readonly": "Der Arbeitsbereich ist schreibgeschützt: Programme laufen, aber Änderungen können nicht gespeichert werden.",
  "wasbas.app.unsaved_title": "Ungespeicherte Änderungen",
  "wasbas.app.unsaved_message": "WasBas schließen und die ungespeicherten Änderungen verwerfen?",
  "wasbas.app.switch_unsaved": "Ein anderes Projekt öffnen und die ungespeicherten Änderungen verwerfen?",
  "wasbas.app.saved": "Gespeichert",
  "wasbas.app.save_failed": "Speichern fehlgeschlagen: {error}",
  "wasbas.app.saved_copy": "Die Datei wurde anderswo geändert, deshalb wurde deine Fassung als {path} gespeichert",
  "wasbas.app.open_failed": "{path} konnte nicht geöffnet werden: {error}",
  "wasbas.app.run_failed": "Das Programm konnte nicht gestartet werden: {error}",
  "wasbas.app.single_file": "{name} (einzelne Datei)",
  "wasbas.app.preview": "{name} (Vorschau, schreibgeschützt)",
  "wasbas.app.cursor": "Z. {line}, Sp. {col}",
  "wasbas.app.unsaved_tab": "{path} (ungespeichert)",
  "wasbas.toolbar.run": "Ausführen",
  "wasbas.toolbar.run_title": "Programm ausführen (F5)",
  "wasbas.toolbar.stop": "Stopp",
  "wasbas.toolbar.stop_title": "Programm anhalten (Umschalt+F5)",
  "wasbas.toolbar.restart": "Neu starten",
  "wasbas.toolbar.restart_title": "Programm anhalten und erneut ausführen",
  "wasbas.toolbar.profile": "Build-Profil",
  "wasbas.toolbar.profile_debug": "Debug",
  "wasbas.toolbar.profile_ide": "IDE",
  "wasbas.toolbar.profile_release": "Release",
  "wasbas.toolbar.format": "Formatieren",
  "wasbas.toolbar.format_title": "Aktuelle Datei formatieren (Umschalt+Alt+F)",
  "wasbas.toolbar.save": "Speichern",
  "wasbas.toolbar.save_title": "Alle geänderten Dateien speichern (Strg+S)",
  "wasbas.toolbar.fullscreen": "Vollbild",
  "wasbas.toolbar.fullscreen_title": "Das laufende Programm im Vollbild zeigen",
  "wasbas.project.heading": "Projekte",
  "wasbas.project.new": "Neues Projekt",
  "wasbas.project.new_prompt": "Name des neuen Projekts",
  "wasbas.project.default_name": "Mein Programm",
  "wasbas.project.bad_name": "Ein Projektname beginnt mit einem Buchstaben oder einer Ziffer und besteht aus Buchstaben, Ziffern, Leerzeichen, Punkten, Bindestrichen oder Unterstrichen (höchstens 64 Zeichen, kein Punkt oder Leerzeichen am Ende).",
  "wasbas.project.exists": "Ein Projekt namens {name} gibt es schon.",
  "wasbas.project.created": "Projekt {name} angelegt",
  "wasbas.project.empty": "Noch keine Projekte",
  "wasbas.project.new_file": "Neue Datei",
  "wasbas.project.new_file_prompt": "Pfad der neuen Datei im Projekt, zum Beispiel src/util.bas",
  "wasbas.project.file_exists": "{path} gibt es schon.",
  "wasbas.project.bad_file": "Ein Dateipfad endet auf .bas und besteht aus Buchstaben, Ziffern, Leerzeichen, Punkten, Bindestrichen oder Unterstrichen, mit / zwischen Ordnern.",
  "wasbas.project.file_created": "{path} angelegt",
  "wasbas.project.too_many": "Dieses Projekt hat mehr als {limit} .bas-Dateien; nur die ersten {limit} sind geöffnet.",
  "wasbas.examples.heading": "Beispiele",
  "wasbas.examples.loading": "Beispiele werden geladen…",
  "wasbas.examples.empty": "Keine Beispiele",
  "wasbas.examples.load_failed": "Die Beispiele konnten nicht geladen werden.",
  "wasbas.examples.copied": "Beispiel nach {path} kopiert",
  "wasbas.examples.open_title": "{title} in ein neues Projekt kopieren",
  "wasbas.examples.preview_title": "{title} anzeigen (schreibgeschützt)",
  "wasbas.console.tab_console": "Konsole",
  "wasbas.console.tab_problems": "Probleme",
  "wasbas.console.tab_output": "Ausgabe",
  "wasbas.console.no_problems": "Keine Probleme",
  "wasbas.console.clear": "Konsole leeren",
  "wasbas.console.no_build": "Noch kein Build",
  "wasbas.console.build_ok": "{entry} mit dem Profil {profile} übersetzt: {total} Bytes",
  "wasbas.console.build_sizes": "Code {code} Bytes, Daten {data} Bytes",
  "wasbas.console.build_modules": "Module: {list}",
  "wasbas.console.build_imports": "Importe: {list}",
  "wasbas.console.none": "keine",
  "wasbas.console.jump": "Gehe zu Zeile {line}",
  "wasbas.console.severity_error": "Fehler",
  "wasbas.console.severity_warning": "Warnung",
  "wasbas.console.severity_info": "Information",
  "wasbas.console.severity_hint": "Hinweis",
  "wasbas.run.building": "Wird übersetzt…",
  "wasbas.run.running": "Läuft",
  "wasbas.run.input": "Wartet auf Eingabe",
  "wasbas.run.sleeping": "Pausiert",
  "wasbas.run.waiting_key": "Taste drücken",
  "wasbas.run.idle": "Bereit",
  "wasbas.run.done": "Programm beendet (Exit-Code {code})",
  "wasbas.run.stopped": "Programm angehalten",
  "wasbas.run.replaced": "Der Runner reagierte nicht und wurde neu gestartet",
  "wasbas.run.error": "Laufzeitfehler {number}: {message} (Zeile {line})",
  "wasbas.run.trap": "Das Programm ist abgestürzt: {detail}",
  "wasbas.run.build_failed": "Übersetzung mit {count} Fehlern gescheitert",
  "wasbas.run.ready_timeout": "Der Runner ist nicht gestartet",
  "wasbas.run.network_error": "Der Server ist nicht erreichbar",
  "wasbas.editor.checking": "Prüfe…",
  "wasbas.editor.problems": "{count} Probleme",
  "wasbas.editor.no_definition": "Keine Definition gefunden",
  "wasbas.editor.format_failed": "Vor dem Formatieren die Syntaxfehler beheben",
  "wasbas.editor.formatted": "Formatiert",
  "wasbas.editor.kind_keyword": "Schlüsselwort",
  "wasbas.editor.kind_type": "Typ",
  "wasbas.editor.kind_builtin": "eingebaut",
  "wasbas.editor.kind_variable": "Variable",
  "wasbas.editor.kind_constant": "Konstante",
  "wasbas.editor.kind_parameter": "Parameter",
  "wasbas.editor.kind_sub": "Sub",
  "wasbas.editor.kind_function": "Function",
  "wasbas.editor.kind_field": "Feld",
  "wasbas.editor.kind_label": "Sprungmarke",
  "wasbas.editor.parameters": "Parameter",
  "wasbas.editor.returns": "Gibt {type} zurück",
  "wasbas.editor.example": "Beispiel",
  "wasbas.editor.load_failed": "Der Editor konnte nicht geladen werden",
  "wasbas.rt.3": "Return ohne GoSub",
  "wasbas.rt.4": "Keine DATA mehr",
  "wasbas.rt.5": "Unzulässiger Funktionsaufruf",
  "wasbas.rt.6": "Überlauf",
  "wasbas.rt.7": "Kein Speicher mehr",
  "wasbas.rt.9": "Index außerhalb des Bereichs",
  "wasbas.rt.11": "Division durch null",
  "wasbas.rt.13": "Typen passen nicht",
  "wasbas.rt.28": "Kein Stapelspeicher mehr",
  "wasbas.rt.52": "Ungültiger Dateiname oder ungültige Dateinummer",
  "wasbas.rt.53": "Datei nicht gefunden",
  "wasbas.rt.62": "Eingabe hinter dem Dateiende",
  "wasbas.rt.91": "Objektvariable nicht gesetzt",
  "wasbas.diag.WB1001": "Ungültiges Zeichen '{char}'",
  "wasbas.diag.WB1002": "Nicht abgeschlossenes Zeichenkettenliteral",
  "wasbas.diag.WB1003": "Fehlerhaftes Zahlenliteral '{text}'",
  "wasbas.diag.WB1004": "Das Zahlenliteral '{text}' passt nicht in {type}",
  "wasbas.diag.WB1005": "Nicht abgeschlossener Blockkommentar",
  "wasbas.diag.WB1006": "Unbekannter Metabefehl '{name}'",
  "wasbas.diag.WB1007": "Die Zeilenfortsetzung '_' muss das letzte Zeichen der Zeile sein",
  "wasbas.diag.WB1010": "{expected} erwartet, {found} gefunden",
  "wasbas.diag.WB1011": "Mit {found} kann keine Anweisung beginnen",
  "wasbas.diag.WB1012": "Ende der Anweisung erwartet, {found} gefunden",
  "wasbas.diag.WB1013": "Zu '{opener}' fehlt das '{closer}'",
  "wasbas.diag.WB1014": "Zu '{closer}' gibt es kein passendes '{opener}'",
  "wasbas.diag.WB1015": "'Next {found}' passt nicht zu 'For {expected}'",
  "wasbas.diag.WB1016": "Eine Do-Schleife kann nicht zugleich bei Do und bei Loop eine Bedingung haben",
  "wasbas.diag.WB1017": "'Case Else' muss der letzte Case sein",
  "wasbas.diag.WB1018": "'{clause}' kann nicht auf 'Else' folgen",
  "wasbas.diag.WB1019": "'{kind}' ist innerhalb einer Prozedur nicht erlaubt",
  "wasbas.diag.WB1020": "'Exit {kind}' steht nicht in einem {kind}-Block",
  "wasbas.diag.WB1021": "'Continue {kind}' steht nicht in einer {kind}-Schleife",
  "wasbas.diag.WB1022": "'Return' in einer Sub kann keinen Wert haben",
  "wasbas.diag.WB1023": "'Return' in einer Function braucht einen Wert",
  "wasbas.diag.WB1024": "'Return' ist nur innerhalb einer Sub oder Function erlaubt",
  "wasbas.diag.WB1025": "Unbekannte Option '{name}'",
  "wasbas.diag.WB1026": "Option-Anweisungen müssen vor allen anderen Anweisungen stehen",
  "wasbas.diag.WB1027": "'{kind}' kann nicht in einem einzeiligen If stehen",
  "wasbas.diag.WB1028": "'Case' ist nur innerhalb von 'Select Case' erlaubt",
  "wasbas.diag.WB1029": "Das TYPE-Feld '{name}' braucht 'As <Typ>'",
  "wasbas.diag.WB2001": "'{name}' ist nicht deklariert",
  "wasbas.diag.WB2002": "'{name}' ist in diesem Gültigkeitsbereich schon deklariert",
  "wasbas.diag.WB2003": "An '{name}' kann nichts zugewiesen werden",
  "wasbas.diag.WB2004": "'{name}' ist keine Sub und keine Function",
  "wasbas.diag.WB2005": "Die Sub '{name}' gibt keinen Wert zurück",
  "wasbas.diag.WB2006": "Unbekannter Typ '{name}'",
  "wasbas.diag.WB2007": "Die Sprungmarke '{name}' ist nicht definiert",
  "wasbas.diag.WB2008": "Die Sprungmarke '{name}' ist schon definiert",
  "wasbas.diag.WB2009": "'{name}' braucht einen Typ: ergänze 'As <Typ>' oder einen Startwert",
  "wasbas.diag.WB2010": "'{name}' erwartet {expected} Argument(e), erhielt aber {got}",
  "wasbas.diag.WB2011": "Keine Überladung von '{name}' akzeptiert ({args})",
  "wasbas.diag.WB2012": "Der Parameter '{name}' muss Optional sein, weil ein früherer Parameter Optional ist",
  "wasbas.diag.WB2013": "Der optionale Parameter '{name}' braucht einen konstanten Standardwert",
  "wasbas.diag.WB2014": "{what} braucht eine Variable, ein Array-Element oder ein Feld",
  "wasbas.diag.WB2015": "Das ByRef-Argument für '{param}' muss den Typ {to} haben, gefunden wurde {from}",
  "wasbas.diag.WB2016": "'Static' ist nur innerhalb einer Sub oder Function erlaubt",
  "wasbas.diag.WB2101": "Typen passen nicht: {from} kann nicht in {to} umgewandelt werden",
  "wasbas.diag.WB2102": "Der Operator '{op}' ist für {left} und {right} nicht definiert",
  "wasbas.diag.WB2103": "Der Operator '{op}' ist für {type} nicht definiert",
  "wasbas.diag.WB2104": "Typen passen nicht: {from} kann nicht an {to} zugewiesen werden",
  "wasbas.diag.WB2105": "Die Umwandlung von {from} in {to} kann Daten verlieren; verwende {fn}",
  "wasbas.diag.WB2106": "Eine Bedingung muss Boolean oder numerisch sein, gefunden wurde {type}",
  "wasbas.diag.WB2107": "'{name}' ist kein Array",
  "wasbas.diag.WB2108": "'{name}' hat {expected} Dimension(en), angegeben wurden aber {got} Index(e)",
  "wasbas.diag.WB2109": "Die Array-Grenzen des TYPE-Felds '{name}' müssen konstant sein",
  "wasbas.diag.WB2110": "Der TYPE '{type}' hat kein Feld '{field}'",
  "wasbas.diag.WB2111": "'.' braucht einen TYPE-Wert, gefunden wurde {type}",
  "wasbas.diag.WB2112": "Ein konstanter Ausdruck ist erforderlich",
  "wasbas.diag.WB2113": "Der konstante Wert passt nicht in {type}",
  "wasbas.diag.WB2114": "Division durch null in einem konstanten Ausdruck",
  "wasbas.diag.WB2115": "Die Variable der For-Schleife muss eine numerische Variable sein",
  "wasbas.diag.WB2116": "'{name}' hat feste Grenzen und kann nicht mit ReDim geändert werden",
  "wasbas.diag.WB2117": "ReDim kann die Zahl der Dimensionen von '{name}' nicht von {from} auf {to} ändern",
  "wasbas.diag.WB2118": "Der TYPE '{name}' kann sich nicht selbst enthalten",
  "wasbas.diag.WB3001": "Die Variable '{name}' ist deklariert, wird aber nie verwendet",
  "wasbas.diag.WB3002": "Nicht erreichbarer Code",
  "wasbas.diag.WB3003": "Die Function '{name}' gibt nicht auf allen Codepfaden einen Wert zurück",
  "wasbas.diag.WB3101": "Die implizite Umwandlung von {from} in {to} rundet zur nächsten geraden ganzen Zahl",
  "wasbas.diag.WB3204": "'{name}' wird ByRef an '{proc}' übergeben und dort auch direkt verwendet oder zweimal übergeben; Copy-in/Copy-out kann sich von QBasic unterscheiden",
  "wasbas.diag.WB4001": "'{feature}' wird in dieser Version von WasBas nicht unterstützt",
  "wasbas.diag.WB5001": "Blöcke sind tiefer als {limit} verschachtelt",
  "wasbas.diag.WB5002": "Der Ausdruck ist tiefer als {limit} verschachtelt",
  "wasbas.diag.WB5003": "Der Quelltext ist größer als {limit} Bytes",
  "wasbas.diag.WB5004": "Zeile {line} ist länger als {limit} Zeichen",
  "wasbas.diag.WB5005": "Das Projekt hat mehr als {limit} Dateien",
  "wasbas.diag.WB5006": "Die Übersetzung dauerte länger als {limit} ms",
  "wasbas.diag.WB5007": "Das übersetzte Programm ist größer als {limit} Bytes",
  "wasbas.diag.WB5008": "Der Compiler ist ausgelastet; bitte gleich noch einmal versuchen",
  "wasbas.diag.WB6002": "wasbas.json ist ungültig: {detail}",
  "wasbas.diag.WB6003": "wasbas.json: unbekanntes Feld '{field}'",
  "wasbas.diag.WB6004": "Die Einstiegsdatei '{path}' wurde nicht gefunden",
  "wasbas.diag.WB9001": "Interner Compilerfehler: {detail}. Bitte melde diesen Fehler.",
  "wasbas.diag.WB9002": "Interner Compilerfehler: IR-Prüfung nach {pass} fehlgeschlagen: {detail}. Bitte melde diesen Fehler.",
  "wasbas.diag.WB9003": "Interner Compilerfehler: Wasm-Validierung fehlgeschlagen: {detail}. Bitte melde diesen Fehler."
}
```

- [ ] **Step 5: Create the 14 byte copies of the English file**

```bash
for l in cs da el es fr hi it ja nl no pl pt sv zh; do cp ui/lang/wasbas/en.json "ui/lang/wasbas/$l.json"; done
ls ui/lang/wasbas | wc -l
```
Expected: `16`.

- [ ] **Step 6: Run the i18n guards**

```bash
go test ./ui -run '(?i)(TestWasBasTranslations|Translations_AllKeysPresentInAllLanguages|Translations_AllLanguageFilesExist|Translations_AllJSONFilesParse|Translations_NoNestedStructures|DesktopDynamicI18nPrefixKeysExistInAllLanguages)' -count=1
gofmt -l ui/desktop_wasbas_i18n_test.go
```
Expected:
- `ok  	aurago/ui` and no `gofmt` output.
- If `TestWasBasTranslations` stops with "the Go catalog has no WB5008", Part A task A3 has not landed. Report that dependency and do not edit the catalog.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): add the WasBas locale files and the i18n guard" -- ui/desktop_wasbas_i18n_test.go ui/lang/wasbas/cs.json ui/lang/wasbas/da.json ui/lang/wasbas/de.json ui/lang/wasbas/el.json ui/lang/wasbas/en.json ui/lang/wasbas/es.json ui/lang/wasbas/fr.json ui/lang/wasbas/hi.json ui/lang/wasbas/it.json ui/lang/wasbas/ja.json ui/lang/wasbas/nl.json ui/lang/wasbas/no.json ui/lang/wasbas/pl.json ui/lang/wasbas/pt.json ui/lang/wasbas/sv.json ui/lang/wasbas/zh.json
```
Expected: detect-changes shows only the new files, and the helper prints the new commit with 17 files.

### Task D3: IDE stylesheet and its scope guard

Batch 2. This task creates the stylesheet and the registration test file. Later tasks append to that file: D6 adds the script key and panel contract tests, D7 adds the desktop registration test and D8 adds the app root test.

**Files:**
- Create: `ui/css/desktop-app-wasbas.css`
- Test: `ui/desktop_wasbas_registration_test.go`

- [ ] **Step 1: Write the failing stylesheet guard**

File: `ui/desktop_wasbas_registration_test.go`
```go
package ui

import (
	"os"
	"regexp"
	"strings"
	"testing"
)

// Registration guards of WasBas: the stylesheet scope and tokens, the literal text keys and contracts of the IDE
// scripts, the places where the desktop shell learns about the app and the app root.

const wasbasRegStylesheet = "css/desktop-app-wasbas.css"

var (
	wasbasRegCommentRE = regexp.MustCompile(`(?s)/\*.*?\*/`)
	// A --vd-mat-* token without a fallback would leave a property unset on skins that do not define it.
	wasbasRegBareMatRE = regexp.MustCompile(`var\(--vd-mat-[a-z0-9-]+\s*\)`)
	wasbasRegMotionRE  = regexp.MustCompile(`\b(?:transition|animation)\s*:`)
)

func wasbasRegRead(t *testing.T, rel string) string {
	t.Helper()
	raw, err := os.ReadFile(rel)
	if err != nil {
		t.Fatalf("read %s: %v", rel, err)
	}
	return string(raw)
}

// wasbasRegSplitTop splits a selector list at commas outside brackets and parentheses.
func wasbasRegSplitTop(list string) []string {
	var out []string
	depth := 0
	start := 0
	for i := 0; i < len(list); i++ {
		switch list[i] {
		case '(', '[':
			depth++
		case ')', ']':
			depth--
		case ',':
			if depth == 0 {
				out = append(out, strings.TrimSpace(list[start:i]))
				start = i + 1
			}
		}
	}
	return append(out, strings.TrimSpace(list[start:]))
}

// wasbasRegWalkCSS visits every style rule of css and reports the selectors that do not start with .wb-. Grouping
// at-rules (media, supports, container, starting-style, layer) are entered; keyframes and font faces are refused.
func wasbasRegWalkCSS(t *testing.T, css string) {
	t.Helper()
	i := 0
	n := len(css)
	for i < n {
		for i < n && strings.ContainsRune(" \t\r\n;", rune(css[i])) {
			i++
		}
		if i >= n {
			return
		}
		start := i
		depth := 0
		var quote byte
		for ; i < n; i++ {
			c := css[i]
			if quote != 0 {
				if c == '\\' {
					i++
				} else if c == quote {
					quote = 0
				}
				continue
			}
			if c == '\'' || c == '"' {
				quote = c
			} else if c == '(' || c == '[' {
				depth++
			} else if c == ')' || c == ']' {
				depth--
			} else if depth == 0 && (c == '{' || c == ';') {
				break
			}
		}
		if i >= n || css[i] == ';' {
			i++
			continue
		}
		prelude := strings.TrimSpace(css[start:i])
		i++
		bodyStart := i
		level := 1
		quote = 0
		for ; i < n && level > 0; i++ {
			c := css[i]
			if quote != 0 {
				if c == '\\' {
					i++
				} else if c == quote {
					quote = 0
				}
				continue
			}
			switch c {
			case '\'', '"':
				quote = c
			case '{':
				level++
			case '}':
				level--
			}
		}
		body := css[bodyStart : i-1]
		if strings.HasPrefix(prelude, "@") {
			word := strings.ToLower(strings.FieldsFunc(prelude[1:], func(r rune) bool { return r == ' ' || r == '(' })[0])
			switch word {
			case "media", "supports", "container", "starting-style", "layer":
				wasbasRegWalkCSS(t, body)
			case "keyframes", "-webkit-keyframes", "font-face":
				t.Errorf("%s: @%s is not used by this sheet", wasbasRegStylesheet, word)
			default:
				t.Errorf("%s: unsupported at-rule %q", wasbasRegStylesheet, prelude)
			}
			continue
		}
		for _, sel := range wasbasRegSplitTop(prelude) {
			if !strings.HasPrefix(sel, ".wb-") {
				t.Errorf("%s: selector %q does not start with .wb-", wasbasRegStylesheet, sel)
			}
		}
	}
}

// The stylesheet stays inside .wb-, takes every colour from tokens (each --vd-mat-* with a fallback) and gates its motion.
func TestWasBasStylesheetScoped(t *testing.T) {
	t.Parallel()
	css := wasbasRegCommentRE.ReplaceAllString(wasbasRegRead(t, wasbasRegStylesheet), "")
	for label, pattern := range map[string]string{
		"hex colour":      `#[0-9a-fA-F]{3,8}\b`,
		"colour function": `\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(\s*[\d.]`,
		"named colour":    `(?i)[:\s(,](?:white|black|red|green|blue|gray|grey|orange|yellow|purple)\b\s*[;,)]`,
		"url":             `url\(`,
		"import":          `@import`,
		"theme id":        `data-theme=`,
	} {
		if match := regexp.MustCompile(pattern).FindString(css); match != "" {
			t.Errorf("%s has a %s: %q", wasbasRegStylesheet, label, match)
		}
	}
	if strings.Count(css, "!important") != 1 || !strings.Contains(css, ".wb-app [hidden] { display: none !important; }") {
		t.Error("the only !important allowed is the [hidden] rule")
	}
	if !strings.Contains(css, "var(--vd-mat-") {
		t.Error("the sheet must read the desktop material tokens (--vd-mat-*)")
	}
	if bare := wasbasRegBareMatRE.FindString(css); bare != "" {
		t.Errorf("%s has no fallback; every --vd-mat-* token needs one", bare)
	}
	for _, marker := range []string{
		"grid-template-rows: auto auto minmax(0, 1fr) 200px;",
		"grid-template-columns: 220px minmax(0, 1fr) 45%;",
		".wb-runner-pane .wb-runner-frame { display: block; width: 100%; height: 100%; border: 0;",
		".wb-editor-host { grid-row: 2;",
		".wb-editor-error {",
		`.wb-sev[data-severity="error"]`,
		`.wb-tab[data-dirty="true"]::after`,
		"@container (max-width: 1000px)",
	} {
		if !strings.Contains(css, marker) {
			t.Errorf("%s is missing %q", wasbasRegStylesheet, marker)
		}
	}
	gate := strings.Index(css, "@media (prefers-reduced-motion: no-preference)")
	if gate < 0 {
		t.Fatalf("%s has no reduced-motion gate", wasbasRegStylesheet)
	}
	for _, motion := range wasbasRegMotionRE.FindAllStringIndex(css, -1) {
		if motion[0] < gate {
			t.Errorf("a transition or animation at offset %d sits outside @media (prefers-reduced-motion: no-preference)", motion[0])
		}
	}
	if strings.Count(css, "{") != strings.Count(css, "}") {
		t.Fatal("unbalanced braces")
	}
	wasbasRegWalkCSS(t, css)
}
```

- [ ] **Step 2: Run the guard and watch it fail**

```bash
go test ./ui -run 'TestWasBasStylesheetScoped' -count=1
```
Expected: FAIL with `read css/desktop-app-wasbas.css: open css/desktop-app-wasbas.css: ...` (the file does not exist yet).

- [ ] **Step 3: Write the stylesheet**

The editor brings its own CodeMirror theme (Part F). It only needs `.wb-editor-host` to have a definite height, and a stretched grid item has one. `.wb-editor-error` styles the paragraph that Part F writes into the host when the CodeMirror bundle cannot load.

File: `ui/css/desktop-app-wasbas.css`
```css
/* WasBas IDE: toolbar, projects and examples on the left, the editor with file tabs, the runner pane on the right and
   the Console/Problems/Output panel at the bottom. Tokens only (--vd-mat-*, --vd-*, --ds-*), every --vd-mat-* token
   with a fallback and no hex or literal colour functions, so the app follows every desktop skin. Every selector starts
   with .wb-; every transition sits inside @media (prefers-reduced-motion: no-preference). The editor brings its own
   CodeMirror theme and fills .wb-editor-host, a stretched grid item and therefore of definite height. */
.wb-app { --wb-line: var(--vd-mat-divider, var(--vd-theme-border)); --wb-mono: var(--vd-mat-mono-font, ui-monospace, SFMono-Regular, Consolas, monospace); --wb-ok: var(--ds-color-success-fg); --wb-warn: var(--ds-color-warning-fg); --wb-err: var(--ds-color-danger-fg); --wb-info: var(--vd-accent); position: relative; display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto minmax(0, 1fr) 200px; width: 100%; height: 100%; min-width: 0; min-height: 0; overflow: hidden; isolation: isolate; container-type: inline-size; color: var(--vd-text); background: var(--vd-mat-canvas, var(--vd-theme-app-bg)); font: 13px/1.45 var(--vd-font-ui, system-ui, sans-serif); }
.wb-app * { box-sizing: border-box; }
.wb-app :where(button, input, select) { font: inherit; color: inherit; }
.wb-app [hidden] { display: none !important; }
.wb-app :is(button, select, .wb-console-out):focus-visible { outline: var(--ds-focus-ring-width) solid var(--ds-color-border-focus); outline-offset: var(--ds-focus-ring-offset); }
.wb-app :is(button, select):disabled { opacity: .5; cursor: not-allowed; }
.wb-glyph { width: 15px; height: 15px; flex: 0 0 auto; fill: currentColor; }
.wb-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }

/* Toolbar */
.wb-toolbar { grid-row: 1; display: flex; flex-wrap: wrap; align-items: center; gap: var(--ds-space-2); min-height: 44px; padding: 6px var(--ds-space-3); border-bottom: 1px solid var(--wb-line); background: var(--vd-mat-bar, var(--vd-theme-panel-bg)); box-shadow: var(--vd-mat-bar-edge, none); }
.wb-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 30px; padding: 0 10px; border: 1px solid var(--vd-mat-btn-border, var(--vd-theme-border)); border-radius: var(--vd-mat-btn-radius, var(--ds-radius-sm)); background: var(--vd-mat-btn, var(--vd-theme-control-bg)); box-shadow: var(--vd-mat-btn-shadow, none); color: var(--vd-mat-btn-text, inherit); font-weight: 600; white-space: nowrap; cursor: pointer; }
.wb-btn:hover:not(:disabled) { background: var(--vd-mat-btn-hover, var(--vd-theme-control-hover)); }
.wb-btn[data-variant="primary"] { border-color: var(--vd-mat-selected-color, var(--vd-theme-accent-border)); background: var(--vd-mat-selected, var(--vd-theme-accent-soft)); box-shadow: var(--vd-mat-selected-edge, none); color: var(--vd-mat-selected-text, inherit); }
.wb-btn[data-wb="stop"]:not(:disabled) { color: var(--wb-err); }
.wb-field { display: inline-flex; align-items: center; gap: 6px; color: var(--vd-mat-label-color, var(--vd-theme-muted)); font-size: 12px; font-weight: 600; }
.wb-select { height: 30px; padding: 0 6px; border: 1px solid var(--vd-mat-field-border, var(--vd-theme-border)); border-radius: var(--vd-mat-field-radius, var(--ds-radius-sm)); background: var(--vd-mat-field, var(--vd-theme-control-bg)); color: var(--vd-text); font-weight: 400; }
.wb-sep { align-self: stretch; width: 1px; margin: 4px 2px; background: var(--wb-line); }
.wb-fill { flex: 1 1 auto; }
.wb-project-name { overflow: hidden; max-width: 32ch; color: var(--vd-text); font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.wb-flash { overflow: hidden; max-width: 40ch; color: var(--vd-theme-muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.wb-flash[data-kind="error"] { color: var(--wb-err); }
.wb-cursor { color: var(--vd-theme-muted); font: 12px/1 var(--wb-mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
.wb-run-status { display: inline-flex; align-items: center; gap: 6px; padding: 2px 10px; border: 1px solid var(--wb-line); border-radius: var(--ds-radius-full); font-size: 12px; white-space: nowrap; }
.wb-run-status::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--vd-theme-muted); }
.wb-run-status[data-state="building"]::before { background: var(--wb-warn); }
.wb-run-status:is([data-state="running"], [data-state="sleeping"])::before { background: var(--wb-ok); }
.wb-run-status:is([data-state="input"], [data-state="waiting_key"])::before { background: var(--wb-info); }

/* Read-only banner */
.wb-readonly { grid-row: 2; margin: 0; padding: 6px var(--ds-space-3); border-bottom: 1px solid var(--wb-line); background: color-mix(in srgb, var(--wb-warn) 14%, var(--vd-mat-canvas, var(--vd-theme-app-bg))); font-size: 12px; }

/* Body: projects and examples, editor, runner */
.wb-body { grid-row: 3; display: grid; grid-template-columns: 220px minmax(0, 1fr) 45%; grid-template-rows: minmax(0, 1fr); min-width: 0; min-height: 0; }
.wb-side { grid-column: 1; grid-row: 1; display: flex; flex-direction: column; min-height: 0; overflow: auto; scrollbar-width: thin; border-right: 1px solid var(--wb-line); background: var(--vd-mat-side, var(--vd-theme-panel-bg)); box-shadow: var(--vd-mat-side-edge, none); }
.wb-side-section { padding: 6px; }
.wb-side-section + .wb-side-section { border-top: 1px solid var(--wb-line); }
.wb-side-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 30px; padding: 2px 2px 2px 6px; }
.wb-side-title { margin: 0; color: var(--vd-mat-heading-color, var(--vd-text)); font-family: var(--vd-mat-heading-font, inherit); font-size: 12px; font-weight: var(--vd-mat-heading-weight, 700); letter-spacing: var(--vd-mat-heading-tracking, .03em); text-transform: var(--vd-mat-heading-transform, uppercase); }
.wb-side-note { margin: 4px 8px; color: var(--vd-theme-muted); font-size: 12px; }
.wb-side-note[data-kind="error"] { color: var(--wb-err); }
.wb-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; margin: 0; padding: 0; list-style: none; }
.wb-item { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; width: 100%; min-height: 30px; padding: 4px 8px; border: 1px solid transparent; border-radius: var(--ds-radius-sm); background: transparent; text-align: left; cursor: pointer; }
.wb-item:hover { background: var(--vd-mat-hover, var(--vd-theme-control-hover)); }
.wb-item[aria-current="true"] { border-color: var(--vd-mat-selected-color, var(--vd-theme-accent-border)); background: var(--vd-mat-selected, var(--vd-theme-accent-soft)); box-shadow: var(--vd-mat-selected-edge, none); color: var(--vd-mat-selected-text, inherit); }
.wb-item[aria-busy="true"] { cursor: progress; }
.wb-item-title { overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.wb-item-desc { color: var(--vd-theme-muted); font-size: 12px; line-height: 1.35; }
.wb-icon-btn { display: inline-grid; place-items: center; flex: 0 0 auto; width: 26px; height: 26px; padding: 0; border: 1px solid transparent; border-radius: var(--ds-radius-sm); background: transparent; color: inherit; cursor: pointer; }
.wb-icon-btn:hover:not(:disabled) { background: var(--vd-mat-hover, var(--vd-theme-control-hover)); }

/* Editor with file tabs */
.wb-main { grid-column: 2; grid-row: 1; display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); min-width: 0; min-height: 0; }
.wb-tabs-row { display: flex; align-items: stretch; min-height: 32px; border-bottom: 1px solid var(--wb-line); background: var(--vd-mat-bar, var(--vd-theme-panel-bg)); }
.wb-tabs { display: flex; flex: 1 1 auto; min-width: 0; overflow-x: auto; scrollbar-width: thin; }
.wb-tab { display: inline-flex; align-items: center; gap: 6px; max-width: 220px; padding: 0 12px; border: 0; border-right: 1px solid var(--wb-line); background: transparent; color: var(--vd-theme-muted); font: 12px/1 var(--wb-mono); white-space: nowrap; cursor: pointer; }
.wb-tab:hover { color: var(--vd-text); }
.wb-tab[aria-selected="true"] { background: var(--vd-mat-canvas, var(--vd-theme-app-bg)); box-shadow: inset 0 -2px 0 var(--vd-accent); color: var(--vd-text); }
.wb-tab[data-dirty="true"]::after { content: ""; flex: 0 0 auto; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.wb-tab-label { overflow: hidden; text-overflow: ellipsis; }
.wb-tabs-row .wb-icon-btn { align-self: center; margin: 0 4px; }
.wb-editor-host { grid-row: 2; grid-column: 1; position: relative; min-width: 0; min-height: 0; overflow: hidden; }
.wb-editor-error { margin: 0; padding: var(--ds-space-4) var(--ds-space-3); color: var(--wb-err); text-align: center; }
.wb-empty { grid-row: 2; grid-column: 1; display: grid; place-content: center; padding: 24px; color: var(--vd-theme-muted); text-align: center; }

/* Runner */
.wb-runner-pane { grid-column: 3; grid-row: 1; position: relative; min-width: 0; min-height: 0; overflow: hidden; border-left: 1px solid var(--wb-line); background: var(--vd-mat-well, var(--vd-theme-app-bg)); }
.wb-runner-pane .wb-runner-frame { display: block; width: 100%; height: 100%; border: 0; background: transparent; }

/* Console, Problems, Output */
.wb-console { grid-row: 4; display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); min-width: 0; min-height: 0; border-top: 1px solid var(--wb-line); background: var(--vd-mat-side, var(--vd-theme-panel-bg)); }
.wb-console-bar { display: flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 6px; border-bottom: 1px solid var(--wb-line); }
.wb-console-tabs { display: flex; gap: 2px; }
.wb-console-tab { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border: 0; border-radius: var(--ds-radius-sm); background: transparent; color: var(--vd-theme-muted); font-weight: 600; cursor: pointer; }
.wb-console-tab:hover { background: var(--vd-mat-hover, var(--vd-theme-control-hover)); }
.wb-console-tab[aria-selected="true"] { background: var(--vd-mat-selected, var(--vd-theme-accent-soft)); box-shadow: var(--vd-mat-selected-edge, none); color: var(--vd-mat-selected-text, var(--vd-text)); }
.wb-badge { min-width: 18px; padding: 0 5px; border-radius: var(--ds-radius-full); background: color-mix(in srgb, var(--wb-err) 18%, transparent); color: var(--wb-err); font-size: 11px; font-variant-numeric: tabular-nums; line-height: 16px; text-align: center; }
.wb-console-status { margin-left: auto; overflow: hidden; color: var(--vd-theme-muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.wb-console-pane, .wb-problems, .wb-output { grid-row: 2; min-width: 0; min-height: 0; overflow: auto; scrollbar-width: thin; }
.wb-console-pane { background: var(--vd-mat-well, var(--vd-mat-canvas, var(--vd-theme-app-bg))); }
.wb-console-out { margin: 0; padding: 6px 10px; color: var(--vd-text); font: 12px/1.45 var(--wb-mono); white-space: pre-wrap; overflow-wrap: anywhere; }
.wb-console-exit { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 10px 8px; padding: 4px 8px; border-left: 3px solid var(--vd-theme-muted); font-size: 12px; }
.wb-console-exit[data-status="done"] { border-left-color: var(--wb-ok); }
.wb-console-exit[data-status="stopped"] { border-left-color: var(--wb-warn); }
.wb-console-exit:is([data-status="error"], [data-status="trap"], [data-status="build_failed"]) { border-left-color: var(--wb-err); }
.wb-link { padding: 0; border: 0; background: none; color: var(--vd-accent); font: inherit; text-decoration: underline; cursor: pointer; }
.wb-problem-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; margin: 0; padding: 4px; list-style: none; }
.wb-problem { display: grid; grid-template-columns: 10px auto minmax(0, 1fr) auto; align-items: baseline; gap: 8px; width: 100%; padding: 3px 6px; border: 0; border-radius: var(--ds-radius-sm); background: transparent; text-align: left; cursor: pointer; }
.wb-problem:hover { background: var(--vd-mat-hover, var(--vd-theme-control-hover)); }
.wb-sev { align-self: center; width: 10px; height: 10px; border-radius: 50%; background: var(--vd-theme-muted); }
.wb-sev[data-severity="error"] { background: var(--wb-err); }
.wb-sev[data-severity="warning"] { background: var(--wb-warn); }
.wb-sev[data-severity="info"] { background: var(--wb-info); }
.wb-sev[data-severity="hint"] { background: transparent; box-shadow: inset 0 0 0 2px var(--vd-theme-muted); }
.wb-problem-code, .wb-problem-loc { color: var(--vd-theme-muted); font: 12px/1.4 var(--wb-mono); white-space: nowrap; }
.wb-problem-msg { min-width: 0; overflow-wrap: anywhere; }
.wb-problems-empty { padding: 8px 10px; color: var(--vd-theme-muted); }
.wb-output { padding: 6px 10px; }
.wb-output-line { margin: 0 0 2px; font: 12px/1.5 var(--wb-mono); overflow-wrap: anywhere; }
.wb-output-line[data-kind="error"] { color: var(--wb-err); }

/* Narrow windows: the runner moves below the editor */
@container (max-width: 1000px) {
    .wb-body { grid-template-columns: 184px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) minmax(0, 1fr); }
    .wb-side { grid-row: 1 / span 2; }
    .wb-runner-pane { grid-column: 2; grid-row: 2; border-left: 0; border-top: 1px solid var(--wb-line); }
}

@media (prefers-reduced-motion: no-preference) {
    .wb-btn, .wb-icon-btn, .wb-item, .wb-tab, .wb-console-tab, .wb-problem { transition: background-color .12s ease, color .12s ease; }
}
```

- [ ] **Step 4: Run the guards and watch them pass**

```bash
go test ./ui -run '(?i)(TestWasBasStylesheetScoped|ShippedWebAssetsLoadNothingExternal)' -count=1
```
Expected: `ok  	aurago/ui`.

```bash
gofmt -l ui/desktop_wasbas_registration_test.go
```
Expected: no output.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): IDE stylesheet with scope and token guard" -- ui/css/desktop-app-wasbas.css ui/desktop_wasbas_registration_test.go
```
Expected: detect-changes lists only the two new files and reports no `partial`/`truncated`. The commit helper prints the new commit.

### Task D4: Workspace project store (`wasbas-project.js`)

Batch 3. The store reads and writes the workspace only through `ctx.api`, following Part 0 §8.3, P2-13 and P2-14.

Three behaviours the app (D8) relies on:
- **Error codes.** Rejections carry `.code`, one of `readonly`, `bad_name`, `exists`, `bad_path`, `file_exists` or `not_found`, plus `.vars` for the message. A read-only store rejects with `Error('readonly')` as the contract says.
- **Copy path.** `save` and `createFile` return the path that was actually written. On a version conflict the desktop shows the replace/keep-both dialog; if the user picks "keep both", that path differs from the requested one.
- **Extra fields.** A folder project also carries `truncated` and `total`, which the app uses for the `too_many` notice.

**Files:**
- Create: `ui/js/desktop/apps/wasbas/wasbas-project.js`
- Test: `scripts/wasbas/test-desktop-projects.mjs`

- [ ] **Step 1: Write the failing unit test**

File: `scripts/wasbas/test-desktop-projects.mjs`
```js
// Unit tests for the WasBas desktop project store (ui/js/desktop/apps/wasbas/wasbas-project.js, Part 0 §8.3, P2-13,
// P2-14) against an in-memory fake of the desktop file API (GET /api/desktop/files, GET and PUT /api/desktop/file).
// Run: node scripts/wasbas/test-desktop-projects.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'wasbas', 'wasbas-project.js');
const MANIFEST_TEXT = '{\n  "entry": "src/main.bas"\n}\n';

function loadIDE() {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(SOURCE, 'utf8'), sandbox, { filename: SOURCE });
  return sandbox.window.WasBasIDE;
}

// plain copies a value out of the vm realm, so deepStrictEqual compares data and not prototypes.
const plain = (value) => JSON.parse(JSON.stringify(value));

function httpError(status, body) {
  const err = new Error(body.error || `HTTP ${status}`);
  err.status = status;
  err.body = body;
  return err;
}

// fakeDesktop mimics the desktop file routes over a Map of workspace path → text. A missing directory or file is a
// 400 like the real handlers; a PUT whose If-None-Match: * meets an existing file, or whose If-Match is stale, is a
// 409 file_conflict.
function fakeDesktop(initial) {
  const files = new Map(Object.entries(initial || {}));
  const versions = new Map();
  const calls = [];
  let counter = 0;
  const bump = (p) => {
    versions.set(p, `v${++counter}`);
    return versions.get(p);
  };
  for (const p of files.keys()) bump(p);
  const isDir = (p) => p === '' || [...files.keys()].some((f) => f.startsWith(`${p}/`));

  async function api(url, options = {}) {
    const method = options.method || 'GET';
    const headers = { ...(options.headers || {}) };
    calls.push({ url, method, headers, body: options.body ? JSON.parse(options.body) : null });
    const u = new URL(url, 'http://desktop.test');
    const p = u.searchParams.get('path') || '';
    if (u.pathname === '/api/desktop/files' && method === 'GET') {
      if (!isDir(p)) throw httpError(400, { error: 'not a directory' });
      const inside = [...files.keys()].filter((f) => p === '' || f.startsWith(`${p}/`)).sort();
      if (u.searchParams.get('recursive') === 'true') {
        const offset = Number(u.searchParams.get('offset') || 0);
        const limit = Number(u.searchParams.get('limit') || 500);
        const page = inside.slice(offset, offset + limit).map((f) => ({ name: f.slice(f.lastIndexOf('/') + 1), path: f, type: 'file' }));
        return { status: 'ok', files: page, offset, limit, has_more: offset + limit < inside.length };
      }
      const children = new Map();
      for (const f of inside) {
        const rest = p === '' ? f : f.slice(p.length + 1);
        const head = rest.split('/')[0];
        children.set(head, { name: head, path: p ? `${p}/${head}` : head, type: rest.includes('/') ? 'directory' : 'file' });
      }
      return { status: 'ok', files: [...children.values()] };
    }
    if (u.pathname === '/api/desktop/file' && method === 'GET') {
      if (!files.has(p)) throw httpError(400, { error: 'no such file' });
      return { status: 'ok', content: files.get(p), version: versions.get(p) };
    }
    if (u.pathname === '/api/desktop/file' && method === 'PUT') {
      const body = JSON.parse(options.body);
      if (headers['If-None-Match'] === '*' && files.has(body.path)) throw httpError(409, { error: 'file_conflict', code: 'file_conflict' });
      if (headers['If-Match'] && headers['If-Match'] !== versions.get(body.path)) throw httpError(409, { error: 'file_conflict', code: 'file_conflict' });
      files.set(body.path, body.content);
      return { status: 'ok', path: body.path, version: bump(body.path) };
    }
    throw httpError(404, { error: `unexpected ${method} ${u.pathname}` });
  }
  return { api, files, calls, versions };
}

async function rejection(promise) {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error('expected a rejection');
}

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

const IDE = loadIDE();
const t = (key) => key;
const puts = (ws) => ws.calls.filter((c) => c.method === 'PUT');

check('create writes the P2-13 layout, main.bas before wasbas.json, create-only', async () => {
  const ws = fakeDesktop();
  const store = IDE.createProjects({ api: ws.api, t, readonly: false });
  assert.deepEqual(plain(await store.create('  Hello World  ')), { root: 'WasBas/Hello World' });
  assert.equal(ws.files.get('WasBas/Hello World/src/main.bas'), `' Hello World\nPrint "Hello, WasBas!"\n`);
  assert.equal(ws.files.get('WasBas/Hello World/wasbas.json'), MANIFEST_TEXT);
  assert.deepEqual(puts(ws).map((c) => c.body.path), ['WasBas/Hello World/src/main.bas', 'WasBas/Hello World/wasbas.json']);
  for (const put of puts(ws)) {
    assert.equal(put.headers['If-None-Match'], '*');
    assert.equal(put.headers['If-Match'], undefined);
    assert.equal(put.headers['Content-Type'], 'application/json');
  }
});

check('create rejects bad names and existing projects (case-insensitive)', async () => {
  const ws = fakeDesktop({ 'WasBas/Demo/wasbas.json': MANIFEST_TEXT });
  const store = IDE.createProjects({ api: ws.api, t });
  for (const bad of ['', '.hidden', '-dash', 'trailing.', 'a/b', 'x'.repeat(65), 'semi;colon']) {
    assert.equal((await rejection(store.create(bad))).code, 'bad_name', bad);
  }
  const err = await rejection(store.create('demo'));
  assert.equal(err.code, 'exists');
  assert.equal(err.vars.name, 'demo');
  assert.equal(puts(ws).length, 0);
});

check('list returns only folders with wasbas.json, sorted, dot folders skipped', async () => {
  const ws = fakeDesktop({
    'WasBas/beta/wasbas.json': MANIFEST_TEXT,
    'WasBas/beta/src/main.bas': 'Print 1\n',
    'WasBas/Alpha/wasbas.json': MANIFEST_TEXT,
    'WasBas/notes/readme.txt': 'x',
    'WasBas/.trash/wasbas.json': MANIFEST_TEXT,
    'WasBas/loose.bas': 'Print 2\n',
  });
  const store = IDE.createProjects({ api: ws.api, t });
  assert.deepEqual(plain(await store.list()), [{ name: 'Alpha', path: 'WasBas/Alpha' }, { name: 'beta', path: 'WasBas/beta' }]);
  assert.deepEqual(plain(await IDE.createProjects({ api: fakeDesktop().api, t }).list()), []);
});

check('open reads a project folder: manifest first, entry next, hidden and non-.bas files skipped', async () => {
  const ws = fakeDesktop({
    'WasBas/Game/wasbas.json': '{ "entry": "src/game.bas" }\n',
    'WasBas/Game/src/game.bas': 'Print "game"\n',
    'WasBas/Game/src/util.bas': 'Sub Util\nEnd Sub\n',
    'WasBas/Game/a.bas': 'Print "a"\n',
    'WasBas/Game/.git/x.bas': 'ignored',
    'WasBas/Game/notes.txt': 'ignored',
  });
  const store = IDE.createProjects({ api: ws.api, t });
  const project = plain(await store.open('WasBas/Game'));
  assert.equal(project.root, 'WasBas/Game');
  assert.equal(project.single, false);
  assert.equal(project.entry, 'src/game.bas');
  assert.deepEqual(project.files.map((f) => f.path), ['wasbas.json', 'src/game.bas', 'a.bas', 'src/util.bas']);
  assert.equal(project.files[1].text, 'Print "game"\n');
  assert.equal(project.files[1].version, ws.versions.get('WasBas/Game/src/game.bas'));
  assert.equal(project.truncated, false);
  assert.deepEqual(plain(await store.open('WasBas/Game/wasbas.json')).files.map((f) => f.path), project.files.map((f) => f.path));
});

check('open falls back to src/main.bas, then to the only .bas file', async () => {
  const ws = fakeDesktop({
    'WasBas/One/wasbas.json': '{ "entry": "missing.bas" }\n',
    'WasBas/One/src/main.bas': 'Print 1\n',
    'WasBas/One/z.bas': 'Print 2\n',
    'WasBas/Two/only.bas': 'Print 3\n',
  });
  const store = IDE.createProjects({ api: ws.api, t });
  assert.equal((await store.open('WasBas/One')).entry, 'src/main.bas');
  const two = plain(await store.open('WasBas/Two'));
  assert.equal(two.entry, 'only.bas');
  assert.deepEqual(two.files.map((f) => f.path), ['only.bas']);
});

check('a single .bas file opens as a one-file project without scanning its folder', async () => {
  const ws = fakeDesktop({ 'Documents/hello.bas': 'Print "hi"\n', 'Documents/other.bas': 'Print 2\n' });
  const store = IDE.createProjects({ api: ws.api, t });
  const project = plain(await store.open('Documents/hello.bas'));
  assert.deepEqual(project, {
    root: 'Documents',
    single: true,
    entry: 'hello.bas',
    files: [{ path: 'hello.bas', text: 'Print "hi"\n', version: ws.versions.get('Documents/hello.bas') }],
    truncated: false,
  });
  assert.equal(ws.calls.some((c) => c.url.startsWith('/api/desktop/files')), false);
  assert.equal((await rejection(store.open('Documents/missing.bas'))).code, 'not_found');
  assert.equal((await rejection(store.open('WasBas/Nope'))).code, 'not_found');
  assert.equal((await rejection(store.open('../etc'))).code, 'not_found');
});

check('open pages through the recursive listing and keeps at most 200 .bas files, the entry included', async () => {
  const initial = { 'WasBas/Big/wasbas.json': '{ "entry": "zz.bas" }\n', 'WasBas/Big/zz.bas': 'Print 0\n' };
  for (let i = 0; i < 1100; i++) initial[`WasBas/Big/m${String(i).padStart(4, '0')}.bas`] = `Print ${i}\n`;
  const ws = fakeDesktop(initial);
  const project = plain(await IDE.createProjects({ api: ws.api, t }).open('WasBas/Big'));
  assert.equal(ws.calls.filter((c) => c.url.includes('recursive=true')).length, 2);
  assert.equal(project.files.length, 201);
  assert.equal(project.files[0].path, 'wasbas.json');
  assert.equal(project.files[1].path, 'zz.bas');
  assert.equal(project.files[2].path, 'm0000.bas');
  assert.equal(project.truncated, true);
  assert.equal(project.total, 1101);
});

check('save sends If-Match, a stale version is refused, a new file is create-only', async () => {
  const ws = fakeDesktop({ 'WasBas/P/wasbas.json': MANIFEST_TEXT, 'WasBas/P/src/main.bas': 'Print 1\n' });
  const store = IDE.createProjects({ api: ws.api, t });
  const project = plain(await store.open('WasBas/P'));
  const main = project.files.find((f) => f.path === 'src/main.bas');
  const saved = plain(await store.save('WasBas/P', 'src/main.bas', 'Print 2\n', main.version));
  assert.equal(ws.files.get('WasBas/P/src/main.bas'), 'Print 2\n');
  assert.deepEqual(saved, { version: ws.versions.get('WasBas/P/src/main.bas'), path: 'src/main.bas' });
  assert.equal(puts(ws).at(-1).headers['If-Match'], main.version);
  assert.equal(puts(ws).at(-1).headers['If-None-Match'], undefined);
  assert.equal((await rejection(store.save('WasBas/P', 'src/main.bas', 'Print 3\n', main.version))).status, 409);
  assert.equal(ws.files.get('WasBas/P/src/main.bas'), 'Print 2\n');
  const created = plain(await store.createFile('WasBas/P', 'src/util.bas', "' util\n"));
  assert.equal(created.path, 'src/util.bas');
  assert.equal(ws.files.get('WasBas/P/src/util.bas'), "' util\n");
  assert.equal(puts(ws).at(-1).headers['If-None-Match'], '*');
  assert.equal((await rejection(store.createFile('WasBas/P', 'src/UTIL.bas', ''))).code, 'file_exists');
  for (const bad of ['../x.bas', 'notes.txt', '.hidden.bas', 'a//', 'src/bad?.bas', 'dir./x.bas']) {
    assert.equal((await rejection(store.createFile('WasBas/P', bad, ''))).code, 'bad_path', bad);
  }
});

check('copyExample copies into WasBas/<id>, then <id>-2 …, manifest last, paths checked before writing', async () => {
  const detail = { id: 'mandelbrot', title: 'Mandelbrot', files: [{ path: 'wasbas.json', text: MANIFEST_TEXT }, { path: 'src/main.bas', text: 'Print "M"\n' }] };
  const ws = fakeDesktop({ 'WasBas/mandelbrot/wasbas.json': MANIFEST_TEXT });
  const store = IDE.createProjects({ api: ws.api, t });
  assert.deepEqual(plain(await store.copyExample(detail)), { root: 'WasBas/mandelbrot-2' });
  assert.equal(ws.files.get('WasBas/mandelbrot-2/src/main.bas'), 'Print "M"\n');
  assert.equal(ws.files.get('WasBas/mandelbrot-2/wasbas.json'), MANIFEST_TEXT);
  assert.deepEqual(puts(ws).map((c) => c.body.path), ['WasBas/mandelbrot-2/src/main.bas', 'WasBas/mandelbrot-2/wasbas.json']);
  assert.deepEqual(plain(await store.copyExample(detail)), { root: 'WasBas/mandelbrot-3' });
  assert.equal((await rejection(store.copyExample({ id: '../x', files: detail.files }))).code, 'bad_name');
  assert.equal((await rejection(store.copyExample({ id: 'evil', files: [{ path: 'src/main.bas', text: '' }, { path: '../escape.bas', text: '' }] }))).code, 'bad_path');
  assert.equal(puts(ws).some((c) => c.body.path.startsWith('WasBas/evil')), false);
});

check('a read-only store refuses every write with Error("readonly") and still opens', async () => {
  const ws = fakeDesktop({ 'WasBas/P/wasbas.json': MANIFEST_TEXT, 'WasBas/P/src/main.bas': 'Print 1\n' });
  const store = IDE.createProjects({ api: ws.api, t, readonly: true });
  const attempts = [
    () => store.create('New'),
    () => store.save('WasBas/P', 'src/main.bas', 'x', 'v1'),
    () => store.createFile('WasBas/P', 'b.bas', ''),
    () => store.copyExample({ id: 'demo', files: [{ path: 'src/main.bas', text: '' }] }),
  ];
  for (const attempt of attempts) {
    const err = await rejection(attempt());
    assert.equal(err.message, 'readonly');
    assert.equal(err.code, 'readonly');
  }
  assert.equal(puts(ws).length, 0);
  assert.equal((await store.open('WasBas/P')).entry, 'src/main.bas');
});

check('projectUtil: names, new-file paths, templates and freeName', () => {
  const u = IDE.projectUtil;
  assert.equal(u.validName('My program'), true);
  assert.equal(u.validName('My program.'), false);
  assert.equal(u.validNewFile('src/util.bas'), true);
  assert.equal(u.validNewFile('src/util.txt'), false);
  assert.equal(u.mainText('X'), `' X\nPrint "Hello, WasBas!"\n`);
  assert.equal(u.MANIFEST_TEXT, MANIFEST_TEXT);
  assert.equal(u.freeName('My program', ['my program', 'My program 2']), 'My program 3');
  assert.equal(u.freeName('Fresh', []), 'Fresh');
});

let failed = 0;
for (const { name, fn } of checks) {
  try {
    await fn();
  } catch (err) {
    failed++;
    console.error(`FAIL ${name}\n  ${err && err.stack ? err.stack : err}`);
  }
}
if (failed) {
  console.error(`wasbas desktop projects: ${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
console.log(`wasbas desktop projects: ${checks.length} checks OK`);
```

- [ ] **Step 2: Run the test and watch it fail**

```bash
node scripts/wasbas/test-desktop-projects.mjs
```
Expected: the script exits with an error `ENOENT: no such file or directory, open '…ui/js/desktop/apps/wasbas/wasbas-project.js'`.

- [ ] **Step 3: Write the project store**

File: `ui/js/desktop/apps/wasbas/wasbas-project.js`
```js
/* WasBas projects: the workspace side of the IDE (Part 0 §8.3). A project is a folder WasBas/<name>/ with wasbas.json
   and its .bas files (P2-13); a .bas file anywhere else opens as a one-file project whose folder is not scanned
   (P2-14). All I/O goes through the desktop api(): GET /api/desktop/files (also recursive), GET and PUT
   /api/desktop/file. A save sends If-Match with the version that was read and a new file If-None-Match: *, so a change
   made elsewhere is never overwritten silently (the desktop then asks whether to replace it or keep both; "keep both"
   writes another path, which save and createFile return). Rejections carry .code (readonly, bad_name, exists,
   bad_path, file_exists, not_found) and .vars for the message.
   Publishes WasBasIDE.createProjects({api, t, readonly}) and WasBasIDE.projectUtil (pure helpers). */
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};
    const ROOT = 'WasBas';
    const MANIFEST = 'wasbas.json';
    const MANIFEST_TEXT = '{\n  "entry": "src/main.bas"\n}\n';
    const MAIN_PATH = 'src/main.bas';
    const MAX_BAS = 200;
    const LIST_LIMIT = 1000;
    const LIST_PAGES = 5;
    const READ_CONCURRENCY = 6;
    const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,63}$/;
    const SEGMENT_RE = /^[A-Za-z0-9_][A-Za-z0-9 _.-]{0,63}$/;
    const BAS_RE = /\.bas$/i;

    function mainText(name) {
        return "' " + name + '\nPrint "Hello, WasBas!"\n';
    }

    function validName(name) {
        return typeof name === 'string' && NAME_RE.test(name) && !/[. ]$/.test(name);
    }

    function normalize(path) {
        return String(path == null ? '' : path).replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/^\/+|\/+$/g, '');
    }

    // safeRel accepts a relative path without empty, "." or ".." segments and without control or reserved characters.
    function safeRel(path) {
        if (typeof path !== 'string' || !path || path.length > 1024 || /[\0-\x1f\x7f:*?"<>|\\]/.test(path)) return false;
        return path.split('/').every(seg => seg !== '' && seg !== '.' && seg !== '..');
    }

    function validNewFile(path) {
        if (!safeRel(path) || path.length > 240 || !BAS_RE.test(path)) return false;
        return path.split('/').every(seg => SEGMENT_RE.test(seg) && !/[. ]$/.test(seg));
    }

    function dirname(path) {
        const at = path.lastIndexOf('/');
        return at < 0 ? '' : path.slice(0, at);
    }

    function basename(path) {
        return path.slice(path.lastIndexOf('/') + 1);
    }

    function joinPath(dir, rel) {
        return dir ? dir + '/' + rel : rel;
    }

    function relativeTo(root, path) {
        return root && path.startsWith(root + '/') ? path.slice(root.length + 1) : path;
    }

    function hidden(rel) {
        return rel.split('/').some(seg => seg.startsWith('.'));
    }

    function byName(a, b) {
        return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }) || (a < b ? -1 : a > b ? 1 : 0);
    }

    // freeName returns base, or "base 2", "base 3", … up to 99: the first one no name in taken uses (case-insensitive).
    function freeName(base, taken) {
        const used = new Set((taken || []).map(name => String(name).toLowerCase()));
        for (let n = 1; n <= 99; n++) {
            const candidate = n === 1 ? base : base + ' ' + n;
            if (!used.has(candidate.toLowerCase())) return candidate;
        }
        return base;
    }

    function codeError(code, vars) {
        const err = new Error(code);
        err.code = code;
        err.vars = vars || {};
        return err;
    }

    async function mapLimit(items, limit, fn) {
        const out = new Array(items.length);
        let next = 0;
        async function worker() {
            while (next < items.length) {
                const index = next++;
                out[index] = await fn(items[index], index);
            }
        }
        await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
        return out;
    }

    function createProjects(options) {
        const opts = options || {};
        const api = opts.api;
        const readonly = !!opts.readonly;
        if (typeof api !== 'function') throw new TypeError('createProjects needs the desktop api');

        function guardWrite() {
            if (readonly) throw codeError('readonly');
        }

        async function listDir(path) {
            try {
                const body = await api('/api/desktop/files?path=' + encodeURIComponent(path));
                return Array.isArray(body && body.files) ? body.files : [];
            } catch (err) {
                if (err && (err.status === 400 || err.status === 404)) return [];
                throw err;
            }
        }

        async function hasEntry(dir, name) {
            const lower = name.toLowerCase();
            return (await listDir(dir)).some(entry => String((entry && entry.name) || '').toLowerCase() === lower);
        }

        async function readFile(path) {
            const body = await api('/api/desktop/file?path=' + encodeURIComponent(path));
            return { text: typeof (body && body.content) === 'string' ? body.content : '', version: String((body && body.version) || '') };
        }

        async function writeFile(path, text, version) {
            const headers = { 'Content-Type': 'application/json' };
            if (version) headers['If-Match'] = version;
            else headers['If-None-Match'] = '*';
            const body = await api('/api/desktop/file', { method: 'PUT', headers, body: JSON.stringify({ path, content: String(text) }) });
            return { version: String((body && body.version) || ''), path: String((body && body.path) || path) };
        }

        async function list() {
            const dirs = (await listDir(ROOT)).filter(entry => entry && entry.type === 'directory' && entry.name && !String(entry.name).startsWith('.'));
            const found = await mapLimit(dirs, READ_CONCURRENCY, async entry => {
                const path = joinPath(ROOT, String(entry.name));
                const inner = await listDir(path);
                return inner.some(item => item && item.type !== 'directory' && item.name === MANIFEST) ? { name: String(entry.name), path } : null;
            });
            return found.filter(Boolean).sort((a, b) => byName(a.name, b.name));
        }

        async function create(name) {
            guardWrite();
            const clean = String(name == null ? '' : name).trim();
            if (!validName(clean)) throw codeError('bad_name', { name: clean });
            if (await hasEntry(ROOT, clean)) throw codeError('exists', { name: clean });
            const root = joinPath(ROOT, clean);
            // main.bas first: a folder without wasbas.json is not listed, so an interrupted create leaves no project.
            for (const [rel, text] of [[MAIN_PATH, mainText(clean)], [MANIFEST, MANIFEST_TEXT]]) {
                const target = joinPath(root, rel);
                const saved = await writeFile(target, text, '');
                if (saved.path !== target) throw codeError('exists', { name: clean });
            }
            return { root };
        }

        async function open(target) {
            const path = normalize(target);
            if (!safeRel(path)) throw codeError('not_found', { path: String(target == null ? '' : target) });
            if (basename(path) === MANIFEST) return openFolder(dirname(path));
            if (BAS_RE.test(path)) return openSingle(path);
            return openFolder(path);
        }

        async function openSingle(path) {
            let file;
            try {
                file = await readFile(path);
            } catch (err) {
                if (err && (err.status === 400 || err.status === 404)) throw codeError('not_found', { path });
                throw err;
            }
            const name = basename(path);
            return { root: dirname(path), single: true, entry: name, files: [{ path: name, text: file.text, version: file.version }], truncated: false };
        }

        async function listTree(root) {
            const found = [];
            for (let page = 0, offset = 0; page < LIST_PAGES; page++) {
                let body;
                try {
                    body = await api('/api/desktop/files?path=' + encodeURIComponent(root) + '&recursive=true&limit=' + LIST_LIMIT + '&offset=' + offset);
                } catch (err) {
                    if (err && (err.status === 400 || err.status === 404)) throw codeError('not_found', { path: root });
                    throw err;
                }
                const files = Array.isArray(body && body.files) ? body.files : [];
                found.push(...files);
                if (!body.has_more || !files.length) break;
                offset += files.length;
            }
            return found;
        }

        async function openFolder(root) {
            if (!root) throw codeError('not_found', { path: root });
            const prefix = root + '/';
            let manifest = false;
            const bas = [];
            for (const item of await listTree(root)) {
                if (!item || item.type === 'directory') continue;
                const full = normalize(item.path || '');
                const rel = full.startsWith(prefix) ? full.slice(prefix.length) : full;
                if (!safeRel(rel) || hidden(rel)) continue;
                if (rel === MANIFEST) manifest = true;
                else if (BAS_RE.test(rel)) bas.push(rel);
            }
            bas.sort(byName);
            let wanted = '';
            let manifestFile = null;
            if (manifest) {
                manifestFile = await readFile(joinPath(root, MANIFEST));
                try {
                    const parsed = JSON.parse(manifestFile.text);
                    if (parsed && typeof parsed.entry === 'string') wanted = normalize(parsed.entry);
                } catch {
                    wanted = '';
                }
            }
            const entry = [wanted, MAIN_PATH, 'main.bas'].find(candidate => candidate && bas.includes(candidate)) || (bas.length === 1 ? bas[0] : '');
            const ordered = entry ? [entry].concat(bas.filter(rel => rel !== entry)) : bas.slice();
            const kept = ordered.slice(0, MAX_BAS);
            const texts = await mapLimit(kept, READ_CONCURRENCY, rel => readFile(joinPath(root, rel)));
            const files = kept.map((rel, i) => ({ path: rel, text: texts[i].text, version: texts[i].version }));
            if (manifestFile) files.unshift({ path: MANIFEST, text: manifestFile.text, version: manifestFile.version });
            return { root, single: false, entry, files, truncated: ordered.length > MAX_BAS, total: ordered.length };
        }

        async function save(root, path, text, version) {
            guardWrite();
            const rel = normalize(path);
            if (!safeRel(rel)) throw codeError('bad_path', { path: String(path == null ? '' : path) });
            const target = joinPath(root || '', rel);
            const saved = await writeFile(target, text == null ? '' : text, version || '');
            return { version: saved.version, path: relativeTo(root || '', saved.path) };
        }

        async function createFile(root, path, text) {
            guardWrite();
            const rel = normalize(path);
            if (!validNewFile(rel)) throw codeError('bad_path', { path: String(path == null ? '' : path) });
            const target = joinPath(root || '', rel);
            if (await hasEntry(dirname(target), basename(target))) throw codeError('file_exists', { path: rel });
            const saved = await writeFile(target, text == null ? '' : text, '');
            return { version: saved.version, path: relativeTo(root || '', saved.path) };
        }

        async function copyExample(detail) {
            guardWrite();
            const id = String((detail && detail.id) || '');
            const files = Array.isArray(detail && detail.files) ? detail.files.filter(file => file && typeof file.path === 'string') : [];
            if (!validName(id) || !files.length) throw codeError('bad_name', { name: id });
            for (const file of files) {
                const rel = normalize(file.path);
                if (!safeRel(rel) || hidden(rel)) throw codeError('bad_path', { path: file.path });
            }
            const used = new Set((await listDir(ROOT)).map(entry => String((entry && entry.name) || '').toLowerCase()));
            let name = '';
            for (let n = 1; n <= 99 && !name; n++) {
                const candidate = n === 1 ? id : id + '-' + n;
                if (!used.has(candidate.toLowerCase())) name = candidate;
            }
            if (!name) throw codeError('exists', { name: id });
            const root = joinPath(ROOT, name);
            const isManifest = file => normalize(file.path) === MANIFEST;
            for (const file of files.filter(f => !isManifest(f)).concat(files.filter(isManifest))) {
                const target = joinPath(root, normalize(file.path));
                const saved = await writeFile(target, typeof file.text === 'string' ? file.text : '', '');
                if (saved.path !== target) throw codeError('exists', { name });
            }
            return { root };
        }

        return { list, create, open, save, createFile, copyExample };
    }

    IDE.createProjects = createProjects;
    IDE.projectUtil = { ROOT, MANIFEST, MANIFEST_TEXT, MAIN_PATH, MAX_BAS, mainText, validName, validNewFile, safeRel, normalize, dirname, basename, joinPath, freeName };
})();
```

- [ ] **Step 4: Run the tests and watch them pass**

```bash
node scripts/wasbas/test-desktop-projects.mjs
```
Expected: `wasbas desktop projects: 11 checks OK`.

```bash
node --check ui/js/desktop/apps/wasbas/wasbas-project.js
```
Expected: no output, exit code 0.

```bash
go test ./ui -run '(?i)(LineBudget|HardcodedUIToasts|NoLiteralTranslationFallbacks)' -count=1
```
Expected: `ok  	aurago/ui`.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): workspace project store for the IDE" -- ui/js/desktop/apps/wasbas/wasbas-project.js scripts/wasbas/test-desktop-projects.mjs
```
Expected: detect-changes lists only the two new files and reports no `partial`/`truncated`. The commit helper prints the new commit.

### Task D5: Console, Problems and Output panel (`wasbas-console.js`)

Batch 3. This module implements Part 0 §8.2, with the coordinator's accepted §6.4 change: a non-empty `info.message` is printed instead of the status template.

The pure helpers are exported as `WasBasIDE.consoleUtil` and unit-tested. The DOM part is exercised by the browser smoke test (D9). DOM hooks used by D8 and D9:
- `data-wb="console-out"` (stdout `<pre>`), `"console-exit"` and `"console-status"` (`data-state`);
- `"console-tab"` (`data-tab`), `"problem-count"` and `"console-clear"`;
- `"problems"` (`data-count`), holding `"problem"` buttons with `data-code`, `data-file`, `data-line`, `data-col` and `data-severity`;
- `"console-jump"` and `"output"`.

**Files:**
- Create: `ui/js/desktop/apps/wasbas/wasbas-console.js`
- Test: `scripts/wasbas/test-desktop-console.mjs`

- [ ] **Step 1: Write the failing unit test**

File: `scripts/wasbas/test-desktop-console.mjs`
```js
// Unit tests for the pure parts of the WasBas console panel (ui/js/desktop/apps/wasbas/wasbas-console.js, Part 0
// §8.2): the 200,000-character cap, the problem message lookup and the exit line for every onExit payload. The
// runner's own failures (it did not start, the server could not be reached, an HTTP error) carry info.message, which
// wins over the status template (Part 0 §6.4). Texts come from ui/lang/wasbas/en.json.
// Run: node scripts/wasbas/test-desktop-console.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'wasbas', 'wasbas-console.js');
const EN = JSON.parse(readFileSync(path.join(ROOT, 'ui', 'lang', 'wasbas', 'en.json'), 'utf8'));

const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(readFileSync(SOURCE, 'utf8'), sandbox, { filename: SOURCE });
const U = sandbox.window.WasBasIDE.consoleUtil;
// Like the desktop translator: an unknown key comes back as the key itself.
const t = (key, vars) => U.fill(Object.hasOwn(EN, key) ? EN[key] : key, vars);
const plain = (value) => JSON.parse(JSON.stringify(value));

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

check('the console keeps the last 200,000 characters without splitting a surrogate pair', () => {
  assert.equal(U.trimFront('abcdef', 10), 'abcdef');
  assert.equal(U.trimFront('abcdef', 4), 'cdef');
  const smile = String.fromCodePoint(0x1f600);
  assert.equal(U.trimFront(`ab${smile}cd`, 3), 'cd');
  assert.equal(U.trimFront(`ab${smile}cd`, 4), `${smile}cd`);
  assert.equal(U.trimFront('x'.repeat(200005), 200000).length, 200000);
});

check('problems use wasbas.diag.<code> with the args, else the server message', () => {
  assert.equal(U.diagMessage(t, { code: 'WB2001', args: { name: 'missing' }, message: 'server text' }), "'missing' is not declared");
  assert.equal(U.diagMessage(t, { code: 'WB9999', args: {}, message: 'server text' }), 'server text');
  assert.equal(U.locationText('src/main.bas', 3, 7), 'src/main.bas:3:7');
  assert.equal(U.locationText('', 2, 1), '2:1');
  assert.equal(U.locationText('main.bas', 0, 0), 'main.bas');
  assert.equal(U.errorCount([{ severity: 'error' }, { severity: 'warning' }, { severity: 'error' }]), 2);
  assert.equal(U.errorCount([{ severity: 'warning' }]), 1);
});

check('a runner failure prints info.message instead of the status template', () => {
  for (const message of [EN['wasbas.run.ready_timeout'], EN['wasbas.run.network_error'], 'too_large']) {
    assert.deepEqual(plain(U.exitInfo(t, { status: 'trap', detail: message, message })), { status: 'trap', text: message, jump: null });
  }
});

check('every program exit has its template', () => {
  assert.equal(U.exitInfo(t, { status: 'done', exitCode: 0, message: '' }).text, 'Program finished (exit code 0)');
  assert.equal(U.exitInfo(t, { status: 'stopped' }).text, 'Program stopped');
  assert.equal(U.exitInfo(t, { status: 'stopped', replaced: true }).text, 'The runner did not respond and was restarted');
  assert.equal(U.exitInfo(t, { status: 'trap', detail: 'unreachable' }).text, 'The program crashed: unreachable');
  const failed = { status: 'build_failed', diagnostics: [{ severity: 'error' }, { severity: 'error' }, { severity: 'warning' }] };
  assert.equal(U.exitInfo(t, failed).text, 'Build failed with 2 errors');
});

check('a runtime error is localized through wasbas.rt.<n> and offers a jump to its line', () => {
  const exit = plain(U.exitInfo(t, { status: 'error', error: { number: 11, message: 'Division by zero', line: 4, col: 3, file: 'src/main.bas' } }));
  assert.deepEqual(exit, { status: 'error', text: `Runtime error 11: ${EN['wasbas.rt.11']} (line 4)`, jump: { file: 'src/main.bas', line: 4, col: 3 } });
  assert.equal(U.exitInfo(t, { status: 'error', error: { number: 28, message: 'Out of stack space', line: 0, col: 0, file: '' } }).jump, null);
  assert.equal(U.runtimeMessage(t, { number: 250, message: 'Runtime error 250' }), 'Runtime error 250');
});

let failed = 0;
for (const { name, fn } of checks) {
  try {
    await fn();
  } catch (err) {
    failed++;
    console.error(`FAIL ${name}\n  ${err && err.stack ? err.stack : err}`);
  }
}
if (failed) {
  console.error(`wasbas desktop console: ${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
console.log(`wasbas desktop console: ${checks.length} checks OK`);
```

- [ ] **Step 2: Run the test and watch it fail**

```bash
node scripts/wasbas/test-desktop-console.mjs
```
Expected: the script exits with an error `ENOENT: no such file or directory, open '…ui/js/desktop/apps/wasbas/wasbas-console.js'`.

- [ ] **Step 3: Write the console panel**

File: `ui/js/desktop/apps/wasbas/wasbas-console.js`
```js
/* WasBas console panel (Part 0 §8.2): the bottom panel of the IDE with three tabs.
   - Console: the program's stdout (at most 200,000 characters, trimmed from the front without splitting a surrogate
     pair) and one line about how the last run ended. A runner failure (it did not start, the server could not be
     reached, an HTTP error) arrives as onExit info.message and is printed as it is; a runtime error offers a jump to
     its line.
   - Problems: the diagnostics of the last check or build, localized through wasbas.diag.<code> (the server message
     otherwise); a click calls onJump({file, line, col}).
   - Output: what the last build produced (entry, profile, sizes, modules, imports).
   The run state texts come from wasbas.run.<state>. Publishes WasBasIDE.createConsole(host, {t, onJump}) and
   WasBasIDE.consoleUtil (the pure helpers, unit-tested by scripts/wasbas/test-desktop-console.mjs). */
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};
    const MAX_CHARS = 200000;
    const TABS = ['console', 'problems', 'output'];
    const SEVERITIES = ['error', 'warning', 'info', 'hint'];
    const PROFILES = ['debug', 'ide', 'release'];
    const CLEAR_ICON = '<svg class="wb-glyph" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4.1 11.9l7.8-7.8" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
    let serial = 0;

    // The house translator inserts {{name}}; the WasBas texts use {name}. fill handles both.
    function fill(text, vars) {
        let out = String(text);
        for (const [name, value] of Object.entries(vars || {})) out = out.split('{{' + name + '}}').join(String(value)).split('{' + name + '}').join(String(value));
        return out;
    }

    // trimFront keeps the last max characters of text; a cut inside a surrogate pair moves one unit forward.
    function trimFront(text, max) {
        if (text.length <= max) return text;
        let cut = text.length - max;
        const unit = text.charCodeAt(cut);
        if (unit >= 0xdc00 && unit <= 0xdfff) cut++;
        return text.slice(cut);
    }

    // diagMessage localizes a diagnostic; the desktop translator returns the key itself when it has no text.
    function diagMessage(t, diagnostic) {
        const d = diagnostic || {};
        const code = String(d.code || '');
        if (code) {
            const key = 'wasbas.diag.' + code;
            const text = t(key, d.args || {});
            if (text !== key) return text;
        }
        return String(d.message || '');
    }

    function locationText(file, line, col) {
        if (!line) return String(file || '');
        return (file ? file + ':' : '') + line + ':' + col;
    }

    // errorCount counts the errors of a failed build; a list without error-severity entries counts every entry.
    function errorCount(diagnostics) {
        const list = Array.isArray(diagnostics) ? diagnostics : [];
        return list.filter(d => d && d.severity === 'error').length || list.length;
    }

    function runtimeMessage(t, error) {
        const e = error || {};
        const key = 'wasbas.rt.' + (Number(e.number) || 0);
        const text = t(key);
        return text !== key ? text : String(e.message || '');
    }

    // exitInfo turns an onExit payload into the exit line {status, text, jump}; info.message wins over the template.
    function exitInfo(t, info) {
        const data = info || {};
        const status = String(data.status || 'trap');
        const error = data.error || null;
        const line = error ? Number(error.line) || 0 : 0;
        let text;
        if (data.message) text = String(data.message);
        else if (status === 'done') text = t('wasbas.run.done', { code: Number(data.exitCode) || 0 });
        else if (status === 'stopped') text = data.replaced ? t('wasbas.run.replaced') : t('wasbas.run.stopped');
        else if (status === 'error') text = t('wasbas.run.error', { number: Number(error && error.number) || 0, message: runtimeMessage(t, error), line });
        else if (status === 'build_failed') text = t('wasbas.run.build_failed', { count: errorCount(data.diagnostics) });
        else text = t('wasbas.run.trap', { detail: String(data.detail || '') });
        const jump = !data.message && status === 'error' && line > 0 ? { file: String(error.file || ''), line, col: Math.max(1, Number(error.col) || 1) } : null;
        return { status, text, jump };
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = String(text);
        return node;
    }

    function createConsole(host, options) {
        const opts = options || {};
        const rawT = typeof opts.t === 'function' ? opts.t : key => key;
        const t = (key, vars) => fill(rawT(key, vars), vars);
        const onJump = typeof opts.onJump === 'function' ? opts.onJump : () => {};
        const uid = 'wb-console-' + (++serial);
        const controller = new AbortController();
        const signal = controller.signal;

        host.classList.add('wb-console');
        const bar = el('div', 'wb-console-bar');
        const tablist = el('div', 'wb-console-tabs');
        tablist.setAttribute('role', 'tablist');
        tablist.setAttribute('aria-label', t('wasbas.app.title'));
        const labels = { console: t('wasbas.console.tab_console'), problems: t('wasbas.console.tab_problems'), output: t('wasbas.console.tab_output') };
        const tabs = {};
        for (const name of TABS) {
            const tab = el('button', 'wb-console-tab', labels[name]);
            tab.type = 'button';
            tab.id = uid + '-tab-' + name;
            tab.dataset.wb = 'console-tab';
            tab.dataset.tab = name;
            tab.setAttribute('role', 'tab');
            tab.setAttribute('aria-controls', uid + '-panel-' + name);
            tabs[name] = tab;
            tablist.append(tab);
        }
        const badge = el('span', 'wb-badge', '0');
        badge.dataset.wb = 'problem-count';
        badge.hidden = true;
        tabs.problems.append(badge);
        const status = el('span', 'wb-console-status');
        status.dataset.wb = 'console-status';
        status.setAttribute('role', 'status');
        status.setAttribute('aria-live', 'polite');
        const clearButton = el('button', 'wb-icon-btn');
        clearButton.type = 'button';
        clearButton.dataset.wb = 'console-clear';
        clearButton.title = t('wasbas.console.clear');
        clearButton.setAttribute('aria-label', clearButton.title);
        clearButton.innerHTML = CLEAR_ICON;
        bar.append(tablist, status, clearButton);

        const pane = el('div', 'wb-console-pane');
        pane.dataset.wb = 'console-pane';
        const out = el('pre', 'wb-console-out');
        out.dataset.wb = 'console-out';
        out.tabIndex = 0;
        const outText = document.createTextNode('');
        out.append(outText);
        const exitLine = el('div', 'wb-console-exit');
        exitLine.dataset.wb = 'console-exit';
        exitLine.hidden = true;
        pane.append(out, exitLine);
        const problems = el('div', 'wb-problems');
        problems.dataset.wb = 'problems';
        const problemList = el('ul', 'wb-problem-list');
        problems.append(problemList);
        const output = el('div', 'wb-output');
        output.dataset.wb = 'output';
        const panels = { console: pane, problems, output };
        for (const name of TABS) {
            panels[name].id = uid + '-panel-' + name;
            panels[name].setAttribute('role', 'tabpanel');
            panels[name].setAttribute('aria-labelledby', uid + '-tab-' + name);
        }
        host.replaceChildren(bar, pane, problems, output);

        function nearBottom() {
            return pane.scrollHeight - pane.scrollTop - pane.clientHeight < 24;
        }

        function appendStdout(text) {
            if (text == null || text === '') return;
            const stick = nearBottom();
            outText.data = trimFront(outText.data + String(text), MAX_CHARS);
            if (stick) pane.scrollTop = pane.scrollHeight;
        }

        function clear() {
            outText.data = '';
            exitLine.replaceChildren();
            exitLine.hidden = true;
            exitLine.dataset.status = '';
        }

        function setStatus(state, info) {
            const name = String(state || 'idle');
            status.dataset.state = name;
            status.textContent = t('wasbas.run.' + name, info || {});
        }

        function showProblems(diagnostics) {
            const list = Array.isArray(diagnostics) ? diagnostics.filter(Boolean) : [];
            problems.dataset.count = String(list.length);
            badge.textContent = String(list.length);
            badge.hidden = list.length === 0;
            if (!list.length) {
                problemList.replaceChildren(el('li', 'wb-problems-empty', t('wasbas.console.no_problems')));
                return;
            }
            problemList.replaceChildren(...list.map(d => {
                const start = (d.range && d.range.start) || {};
                const line = Math.max(0, Number(start.line) || 0);
                const col = Math.max(0, Number(start.col) || 0);
                const severity = SEVERITIES.includes(d.severity) ? d.severity : 'error';
                const file = String(d.file || '');
                const button = el('button', 'wb-problem');
                button.type = 'button';
                Object.assign(button.dataset, { wb: 'problem', code: String(d.code || ''), file, line: String(line), col: String(col), severity });
                const dot = el('span', 'wb-sev');
                dot.dataset.severity = severity;
                dot.setAttribute('role', 'img');
                dot.setAttribute('aria-label', t('wasbas.console.severity_' + severity));
                dot.title = dot.getAttribute('aria-label');
                button.append(dot, el('span', 'wb-problem-code', d.code || ''), el('span', 'wb-problem-msg', diagMessage(t, d)), el('span', 'wb-problem-loc', locationText(file, line, col)));
                const item = el('li');
                item.append(button);
                return item;
            }));
        }

        function listText(items) {
            return Array.isArray(items) && items.length ? items.join(', ') : t('wasbas.console.none');
        }

        function showBuild(info) {
            const lines = [];
            if (!info) lines.push([t('wasbas.console.no_build'), '']);
            else if (info.ok) {
                const sizes = info.sizes || {};
                const size = n => String(Math.max(0, Number(n) || 0));
                const profile = PROFILES.includes(info.profile) ? t('wasbas.toolbar.profile_' + info.profile) : String(info.profile || '');
                lines.push([t('wasbas.console.build_ok', { entry: info.entry || '', profile, total: size(sizes.total) }), 'ok']);
                lines.push([t('wasbas.console.build_sizes', { code: size(sizes.code), data: size(sizes.data) }), '']);
                lines.push([t('wasbas.console.build_modules', { list: listText(info.modules) }), '']);
                lines.push([t('wasbas.console.build_imports', { list: listText(info.imports) }), '']);
            } else lines.push([t('wasbas.run.build_failed', { count: errorCount(info.diagnostics) }), 'error']);
            output.replaceChildren(...lines.map(([text, kind]) => {
                const line = el('p', 'wb-output-line', text);
                if (kind) line.dataset.kind = kind;
                return line;
            }));
        }

        function showExit(info) {
            const exit = exitInfo(t, info);
            const stick = nearBottom();
            exitLine.dataset.status = exit.status;
            exitLine.replaceChildren(el('span', 'wb-console-exit-text', exit.text));
            if (exit.jump) {
                const jump = el('button', 'wb-link', t('wasbas.console.jump', { line: exit.jump.line }));
                jump.type = 'button';
                Object.assign(jump.dataset, { wb: 'console-jump', file: exit.jump.file, line: String(exit.jump.line), col: String(exit.jump.col) });
                exitLine.append(jump);
            }
            exitLine.hidden = false;
            if (exit.status === 'build_failed') {
                if (info && Array.isArray(info.diagnostics)) showProblems(info.diagnostics);
                selectTab('problems');
            }
            setStatus('idle');
            if (stick) pane.scrollTop = pane.scrollHeight;
        }

        function selectTab(name) {
            const chosen = TABS.includes(name) ? name : 'console';
            for (const tab of TABS) {
                const on = tab === chosen;
                tabs[tab].setAttribute('aria-selected', on ? 'true' : 'false');
                tabs[tab].tabIndex = on ? 0 : -1;
                panels[tab].hidden = !on;
            }
            host.dataset.tab = chosen;
        }

        host.addEventListener('click', event => {
            const target = event.target instanceof Element ? event.target.closest('[data-wb="console-tab"], [data-wb="console-clear"], [data-wb="problem"], [data-wb="console-jump"]') : null;
            if (!target || !host.contains(target)) return;
            const kind = target.dataset.wb;
            if (kind === 'console-tab') selectTab(target.dataset.tab);
            else if (kind === 'console-clear') clear();
            else onJump({ file: target.dataset.file || '', line: Number(target.dataset.line) || 0, col: Number(target.dataset.col) || 0 });
        }, { signal });

        tablist.addEventListener('keydown', event => {
            const at = TABS.indexOf(host.dataset.tab);
            let next = -1;
            if (event.key === 'ArrowRight') next = (at + 1) % TABS.length;
            else if (event.key === 'ArrowLeft') next = (at + TABS.length - 1) % TABS.length;
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = TABS.length - 1;
            if (next < 0) return;
            event.preventDefault();
            selectTab(TABS[next]);
            tabs[TABS[next]].focus();
        }, { signal });

        function dispose() {
            controller.abort();
            host.replaceChildren();
            host.classList.remove('wb-console');
            delete host.dataset.tab;
        }

        selectTab('console');
        setStatus('idle');
        showProblems([]);
        showBuild(null);
        return { appendStdout, clear, setStatus, showProblems, showBuild, showExit, selectTab, dispose };
    }

    IDE.createConsole = createConsole;
    IDE.consoleUtil = { fill, trimFront, diagMessage, locationText, errorCount, runtimeMessage, exitInfo };
})();
```

- [ ] **Step 4: Run the tests and watch them pass**

```bash
node scripts/wasbas/test-desktop-console.mjs
```
Expected: `wasbas desktop console: 5 checks OK`.

```bash
node --check ui/js/desktop/apps/wasbas/wasbas-console.js
```
Expected: no output, exit code 0.

```bash
go test ./ui -run '(?i)(LineBudget|HardcodedUIToasts|NoLiteralTranslationFallbacks|StaticI18nKeysExistInEnglishBundle)' -count=1
```
Expected: `ok  	aurago/ui`. A failure of `TestFrontend_StaticI18nKeysExistInEnglishBundle` that names only `svg-magic.js` is the known foreign failure (Part 0 §11). Report it, do not fix it.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): console, problems and output panel" -- ui/js/desktop/apps/wasbas/wasbas-console.js scripts/wasbas/test-desktop-console.mjs
```
Expected: detect-changes lists only the two new files and reports no `partial`/`truncated`. The commit helper prints the new commit.

### Task D6: Examples panel (`wasbas-examples.js`) and the IDE script guards

Batch 3. The panel implements Part 0 §8.4. The options object takes `readonly` in addition to the contract fields; it only switches the button titles. This task also adds two guards to the registration test:
- every literal `t('wasbas.…')` or `t('desktop.…')` key in `ui/js/desktop/apps/wasbas/*.js` exists in English;
- the three panel modules keep their contract details and leave the names Part 0 reserves for the editor alone.

**Files:**
- Create: `ui/js/desktop/apps/wasbas/wasbas-examples.js`
- Modify: `ui/desktop_wasbas_registration_test.go`

- [ ] **Step 1: Add the failing guards**

Edit: `ui/desktop_wasbas_registration_test.go`
Old:
```go
import (
	"os"
	"regexp"
	"strings"
	"testing"
)
```
New:
```go
import (
	"encoding/json"
	"os"
	"regexp"
	"strings"
	"testing"
)
```

Edit: `ui/desktop_wasbas_registration_test.go`
Old:
```go
	wasbasRegWalkCSS(t, css)
}
```
New:
```go
	wasbasRegWalkCSS(t, css)
}

// wasbasRegKeyRE matches a literal key in a translation call; dynamic keys such as t('wasbas.diag.' + code) do not match.
var wasbasRegKeyRE = regexp.MustCompile(`\bt\(\s*'((?:wasbas|desktop)\.[A-Za-z0-9_.]+)'\s*[,)]`)

// Every literal wasbas.* or desktop.* key that an IDE script passes to t() exists in the English wasbas or desktop file.
func TestWasBasScriptKeysExist(t *testing.T) {
	t.Parallel()
	en := map[string]string{}
	for _, file := range []string{"lang/wasbas/en.json", "lang/desktop/en.json"} {
		var values map[string]string
		if err := json.Unmarshal([]byte(wasbasRegRead(t, file)), &values); err != nil {
			t.Fatalf("parse %s: %v", file, err)
		}
		for key, value := range values {
			en[key] = value
		}
	}
	entries, err := os.ReadDir("js/desktop/apps/wasbas")
	if err != nil {
		t.Fatalf("read js/desktop/apps/wasbas: %v", err)
	}
	checked := 0
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".js") {
			continue
		}
		rel := "js/desktop/apps/wasbas/" + entry.Name()
		for _, hit := range wasbasRegKeyRE.FindAllStringSubmatch(wasbasRegRead(t, rel), -1) {
			checked++
			if strings.TrimSpace(en[hit[1]]) == "" {
				t.Errorf("%s uses t(%q), which lang/wasbas/en.json and lang/desktop/en.json lack", rel, hit[1])
			}
		}
	}
	if checked < 20 {
		t.Errorf("found only %d literal keys in the IDE scripts: the scan is broken", checked)
	}
}

// The panel modules publish their factories on window.WasBasIDE, keep the contract details the app and the smoke test
// rely on, and leave the names Part 0 reserves for the editor alone.
func TestWasBasPanelModulesKeepTheirContracts(t *testing.T) {
	t.Parallel()
	needs := map[string][]string{
		"js/desktop/apps/wasbas/wasbas-project.js": {
			"IDE.createProjects = createProjects;", "IDE.projectUtil = {", "const MAX_BAS = 200;",
			"headers['If-Match'] = version;", "else headers['If-None-Match'] = '*';",
		},
		"js/desktop/apps/wasbas/wasbas-console.js": {
			"IDE.createConsole = createConsole;", "const MAX_CHARS = 200000;", "const key = 'wasbas.diag.' + code;",
			"if (data.message) text = String(data.message);",
		},
		"js/desktop/apps/wasbas/wasbas-examples.js": {
			"IDE.createExamples = createExamples;", "api('/api/wasbas/examples?lang=' + encodeURIComponent(lang))",
			"api('/api/wasbas/examples/' + encodeURIComponent(id) + '?lang=' + encodeURIComponent(lang))",
			"if (token !== seq || disposed) return;",
		},
	}
	for file, parts := range needs {
		src := wasbasRegRead(t, file)
		if !strings.Contains(src, "'use strict';") || !strings.Contains(src, "const IDE = window.WasBasIDE = window.WasBasIDE || {};") {
			t.Errorf("%s must be a strict classic script that attaches to window.WasBasIDE", file)
		}
		for _, part := range parts {
			if !strings.Contains(src, part) {
				t.Errorf("%s does not contain %q", file, part)
			}
		}
		for _, name := range []string{"lang", "createChecker", "checkInternal", "reference", "createEditor"} {
			if strings.Contains(src, "IDE."+name+" =") {
				t.Errorf("%s assigns window.WasBasIDE.%s, which Part 0 reserves for the editor", file, name)
			}
		}
	}
}
```

- [ ] **Step 2: Run the guards and watch the contract test fail**

```bash
go test ./ui -run '(?i)(TestWasBasScriptKeysExist|TestWasBasPanelModulesKeepTheirContracts)' -count=1
```
Expected: FAIL. `TestWasBasPanelModulesKeepTheirContracts` reports `read js/desktop/apps/wasbas/wasbas-examples.js: ...`. `TestWasBasScriptKeysExist` already passes, because it scans the scripts that exist.

- [ ] **Step 3: Write the examples panel**

File: `ui/js/desktop/apps/wasbas/wasbas-examples.js`
```js
/* WasBas examples panel: the demo gallery in the left column (Part 0 §8.4). It lists GET /api/wasbas/examples?lang=
   as buttons with title and description and, on click, fetches GET /api/wasbas/examples/<id>?lang= and hands the body
   to onOpen (the app copies it into a new project, or shows it as a read-only preview). A newer refresh or dispose
   drops answers that are still on the way. Publishes WasBasIDE.createExamples(host, {api, t, lang, onOpen, readonly});
   readonly only switches the button titles. */
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};
    let serial = 0;

    // The house translator inserts {{name}}; the WasBas texts use {name}. fill handles both.
    function fill(text, vars) {
        let out = String(text);
        for (const [name, value] of Object.entries(vars || {})) out = out.split('{{' + name + '}}').join(String(value)).split('{' + name + '}').join(String(value));
        return out;
    }

    function createExamples(host, options) {
        const opts = options || {};
        const api = opts.api;
        const rawT = typeof opts.t === 'function' ? opts.t : key => key;
        const t = (key, vars) => fill(rawT(key, vars), vars);
        const lang = String(opts.lang || 'en');
        const onOpen = typeof opts.onOpen === 'function' ? opts.onOpen : () => {};
        const titleKey = opts.readonly ? 'wasbas.examples.preview_title' : 'wasbas.examples.open_title';
        const uid = 'wb-examples-' + (++serial);
        const controller = new AbortController();
        let seq = 0;
        let disposed = false;
        let busy = false;

        host.classList.add('wb-examples');
        const head = document.createElement('div');
        head.className = 'wb-side-head';
        const title = document.createElement('h2');
        title.className = 'wb-side-title';
        title.id = uid + '-title';
        title.textContent = t('wasbas.examples.heading');
        head.append(title);
        const note = document.createElement('p');
        note.className = 'wb-side-note';
        note.dataset.wb = 'examples-status';
        note.setAttribute('role', 'status');
        const list = document.createElement('ul');
        list.className = 'wb-list';
        list.dataset.wb = 'examples';
        list.setAttribute('aria-labelledby', title.id);
        host.replaceChildren(head, note, list);

        function setNote(text, kind) {
            note.textContent = text || '';
            note.hidden = !text;
            if (kind) note.dataset.kind = kind;
            else delete note.dataset.kind;
        }

        function item(example) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'wb-item';
            button.dataset.wb = 'example';
            button.dataset.id = String(example.id);
            const name = String(example.title || example.id);
            button.title = t(titleKey, { title: name });
            const label = document.createElement('span');
            label.className = 'wb-item-title';
            label.textContent = name;
            button.append(label);
            if (example.description) {
                const desc = document.createElement('span');
                desc.className = 'wb-item-desc';
                desc.textContent = String(example.description);
                button.append(desc);
            }
            const li = document.createElement('li');
            li.append(button);
            return li;
        }

        async function refresh() {
            const token = ++seq;
            list.replaceChildren();
            setNote(t('wasbas.examples.loading'));
            let body;
            try {
                body = await api('/api/wasbas/examples?lang=' + encodeURIComponent(lang));
            } catch (err) {
                if (token === seq && !disposed) setNote(t('wasbas.examples.load_failed'), 'error');
                return;
            }
            if (token !== seq || disposed) return;
            const examples = (Array.isArray(body && body.examples) ? body.examples : []).filter(example => example && example.id)
                .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
            if (!examples.length) {
                setNote(t('wasbas.examples.empty'));
                return;
            }
            setNote('');
            list.replaceChildren(...examples.map(item));
        }

        async function open(button) {
            const id = button.dataset.id;
            if (!id || busy || disposed) return;
            busy = true;
            button.setAttribute('aria-busy', 'true');
            let detail = null;
            try {
                detail = await api('/api/wasbas/examples/' + encodeURIComponent(id) + '?lang=' + encodeURIComponent(lang));
            } catch (err) {
                if (!disposed) setNote(t('wasbas.examples.load_failed'), 'error');
            }
            try {
                if (detail && !disposed) await onOpen(detail);
            } catch (err) {
                console.warn('WasBas example open failed', err);
            } finally {
                busy = false;
                button.removeAttribute('aria-busy');
            }
        }

        list.addEventListener('click', event => {
            const button = event.target instanceof Element ? event.target.closest('[data-wb="example"]') : null;
            if (button && list.contains(button)) open(button);
        }, { signal: controller.signal });

        function dispose() {
            disposed = true;
            seq++;
            controller.abort();
            host.replaceChildren();
            host.classList.remove('wb-examples');
        }

        return { refresh, dispose };
    }

    IDE.createExamples = createExamples;
})();
```

- [ ] **Step 4: Run the guards and watch them pass**

```bash
go test ./ui -run '(?i)(WasBas|LineBudget|HardcodedUIToasts|NoLiteralTranslationFallbacks)' -count=1
```
Expected: `ok  	aurago/ui`.

```bash
node --check ui/js/desktop/apps/wasbas/wasbas-examples.js
```
Expected: no output, exit code 0.

```bash
gofmt -l ui/desktop_wasbas_registration_test.go
```
Expected: no output.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): examples panel and IDE script guards" -- ui/js/desktop/apps/wasbas/wasbas-examples.js ui/desktop_wasbas_registration_test.go
```
Expected: detect-changes lists only the two files and reports no `partial`/`truncated`. The commit helper prints the new commit.

### Task D7: Desktop core registration and main bundle

**Files:**
- Modify: `ui/js/desktop/core/module-loader.js` (one `DESKTOP_APP_ASSETS` line, one `APP_I18N_SECTIONS` line)
- Modify: `ui/js/desktop/core/desktop-foundation.js` (`extensionIconKeys`, `appGlobalName`)
- Modify: `ui/js/desktop/core/menus-and-routing.js` (`renderAppContent` branch)
- Modify: `ui/js/desktop/core/window-shell-runtime.js` (`appWindowSize`, `appWindowMinSize`, `openApp` reuse branch)
- Modify: `ui/js/desktop/core/session-runtime.js` (`defaultAppForExtension` fallback `bas` → `wasbas`)
- Modify: `ui/js/desktop/core/file-associations-runtime.js` (`resolveCandidates`, "Open with")
- Modify: `ui/js/desktop/apps/editor-filemenu.js` (Files window `openFile`)
- Modify: `ui/js/desktop/bundles/main.bundle.js` (rebuilt by `npm run build:ui`)
- Modify: `ui/desktop_wasbas_registration_test.go` (adds `TestDesktopWasBasRegistration`)

- [ ] **Step 1: Guard the shared desktop files and the loader line budget**

```bash
git diff --quiet -- ui/js/desktop/core/module-loader.js scripts/build-ui-bundles.js ui/js/desktop/bundles/main.bundle.js $(node -e "const s=require('fs').readFileSync('scripts/build-ui-bundles.js','utf8');const m=s.match(/const desktopMainParts = \[([\s\S]*?)\];/);console.log(m[1].match(/'[^']+'/g).map(x=>x.slice(1,-1)).join(' '))") && echo CLEAN || echo BLOCKED
wc -l < ui/js/desktop/core/module-loader.js
```
Expected:
- `CLEAN`.
- A line count of at most 1097. This task adds two lines to `module-loader.js`, and `TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget` needs fewer than 1100.
- If it prints `BLOCKED`, or the count is above 1097: stop and report BLOCKED. Edit nothing. Splitting the loader or adding a budget entry for it is outside Part D.

- [ ] **Step 2: Write the failing registration test**

Edit: `ui/desktop_wasbas_registration_test.go`
Old:
```go
	"strings"
	"testing"
)
```
New:
```go
	"strings"
	"testing"

	"aurago/internal/desktop"
)
```

Edit: `ui/desktop_wasbas_registration_test.go`
Old:
```go
				t.Errorf("%s assigns window.WasBasIDE.%s, which Part 0 reserves for the editor", file, name)
			}
		}
	}
}
```
New:
```go
				t.Errorf("%s assigns window.WasBasIDE.%s, which Part 0 reserves for the editor", file, name)
			}
		}
	}
}

// The desktop shell knows WasBas (Part 0 sections 8.5 and 8.6, P2-12, P2-28). This covers the BuiltinApps row, the
// module loader entry (stylesheet, the eight scripts in the frozen order, the i18n section) and the routing branch with
// its full context. It also covers the window presets, the reuse branch, the three .bas paths (default app, Open with,
// Files window), the icon key and the app name in every desktop locale. Every marker must also be in main.bundle.js,
// so a missing npm run build:ui fails here.
func TestDesktopWasBasRegistration(t *testing.T) {
	var row *desktop.AppManifest
	for _, app := range desktop.BuiltinApps() {
		if app.ID == "wasbas" {
			a := app
			row = &a
		}
	}
	if row == nil {
		t.Fatal("desktop.BuiltinApps() has no wasbas row")
	}
	if row.Name != "WasBas" || row.Icon != "wasbas" || row.Entry != "builtin://wasbas" || row.Runtime != desktop.BuiltinRuntime || row.Category != "dev" {
		t.Errorf("wasbas row has wrong fields: %+v", *row)
	}
	if row.Metadata["logo_path"] != "/img/desktop-icons/wasbas.svg" {
		t.Errorf("wasbas row logo_path = %q, want /img/desktop-icons/wasbas.svg", row.Metadata["logo_path"])
	}

	loader := wasbasRegRead(t, "js/desktop/core/module-loader.js")
	at := strings.Index(loader, "\n        wasbas: { styles: ")
	if at < 0 {
		t.Fatal("module-loader.js has no one-line wasbas: { styles: ... } entry in DESKTOP_APP_ASSETS")
	}
	line := loader[at+1:]
	if end := strings.IndexByte(line, '\n'); end >= 0 {
		line = line[:end]
	}
	line = strings.TrimRight(line, "\r")
	if !strings.Contains(line, "styles: appStyles('/css/desktop-app-wasbas.css'),") {
		t.Errorf("the wasbas loader entry must load /css/desktop-app-wasbas.css through appStyles: %s", line)
	}
	want := []string{
		"/js/desktop/apps/wasbas/wasbas-lang.js",
		"/js/desktop/apps/wasbas/wasbas-editor.js",
		"/js/desktop/apps/wasbas/wasbas-check.js",
		"/js/desktop/apps/wasbas/wasbas-run.js",
		"/js/desktop/apps/wasbas/wasbas-project.js",
		"/js/desktop/apps/wasbas/wasbas-console.js",
		"/js/desktop/apps/wasbas/wasbas-examples.js",
		"/js/desktop/apps/wasbas/wasbas.js",
	}
	var got []string
	for _, m := range regexp.MustCompile(`'(/js/[^']+\.js)'`).FindAllStringSubmatch(line, -1) {
		got = append(got, m[1])
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("wasbas loader scripts = %q, want the frozen order %q", got, want)
	}
	if !strings.Contains(loader, "\n        wasbas: ['wasbas'],") {
		t.Error("APP_I18N_SECTIONS must map the wasbas app to the wasbas section")
	}

	bundle := wasbasRegRead(t, "js/desktop/bundles/main.bundle.js")
	markers := map[string][]string{
		"js/desktop/core/desktop-foundation.js": {
			"wasbas: 'WasBasApp',",
			"bas: 'code',",
		},
		"js/desktop/core/menus-and-routing.js": {
			"if (appId === 'wasbas') {",
			"window.AuraDesktopModules.loadAppScript('wasbas').then(() => renderAppContent(id, appId, context))",
			"return window.WasBasApp.render(contentEl(id), id, Object.assign({}, context || {}, {",
			"esc, t, api, readonly: desktopReadonly(), notify: showDesktopNotification,",
			"isActive: () => state.activeWindowId === id,",
			"openApp, confirmDialog, promptDialog,",
			"updateWindowContext: (winId, patch) => { updateWindowContext(winId, patch); scheduleSessionPersist(); }",
		},
		"js/desktop/core/window-shell-runtime.js": {
			"wasbas: { width: 1280, height: 820 },",
			"if (appId === 'wasbas') return { width: 900, height: 560 };",
			"if (appId === 'wasbas' && context && context.path != null && window.WasBasApp && typeof window.WasBasApp.open === 'function') window.WasBasApp.open(existing.id, { path: context.path });",
		},
		"js/desktop/core/session-runtime.js": {
			"normalized === 'bas' ? 'wasbas' : ''",
		},
		"js/desktop/core/file-associations-runtime.js": {
			`} else if (/\.bas$/i.test(name)) {`,
			"add('wasbas', 'desktop.app_wasbas');",
		},
		"js/desktop/apps/editor-filemenu.js": {
			`if (/\.bas$/i.test(entry.name || entry.path)) return openApp((typeof defaultAppForExtension === 'function' && defaultAppForExtension('bas')) || 'wasbas', { path: entry.path });`,
		},
	}
	for file, list := range markers {
		text := wasbasRegRead(t, file)
		for _, marker := range list {
			if !strings.Contains(text, marker) {
				t.Errorf("%s lacks %q", file, marker)
			}
			if !strings.Contains(bundle, marker) {
				t.Errorf("main.bundle.js lacks %q from %s (run npm run build:ui)", marker, file)
			}
		}
	}

	session := wasbasRegRead(t, "js/desktop/core/session-runtime.js")
	if first := strings.SplitN(session, "\n", 2)[0]; strings.Contains(first, "'wasbas'") {
		t.Error("session-runtime.js line 1 (SESSION_SKIP_APP_IDS) must not list wasbas: a restored window reopens its project (P2-12)")
	}

	entries, err := os.ReadDir("lang/desktop")
	if err != nil {
		t.Fatalf("read lang/desktop: %v", err)
	}
	count := 0
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		count++
		var values map[string]string
		if err := json.Unmarshal([]byte(wasbasRegRead(t, "lang/desktop/"+entry.Name())), &values); err != nil {
			t.Errorf("parse lang/desktop/%s: %v", entry.Name(), err)
			continue
		}
		if values["desktop.app_wasbas"] != "WasBas" {
			t.Errorf("lang/desktop/%s: desktop.app_wasbas = %q, want WasBas", entry.Name(), values["desktop.app_wasbas"])
		}
	}
	if count != 16 {
		t.Errorf("found %d desktop locale files, want 16", count)
	}
}
```

- [ ] **Step 3: Run the test and watch it fail**

```bash
go test ./ui -run 'TestDesktopWasBasRegistration' -count=1
```
Expected: `--- FAIL: TestDesktopWasBasRegistration` with `module-loader.js has no one-line wasbas: { styles: ... } entry in DESKTOP_APP_ASSETS`. The BuiltinApps row from D1 already passes.

- [ ] **Step 4: Impact analysis for the shell functions this task edits**

```bash
for sym in renderAppContent appGlobalName appWindowSize appWindowMinSize openApp defaultAppForExtension resolveCandidates renderFiles; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$sym" --direction upstream --repo .; done
git grep -n -e "DESKTOP_APP_ASSETS" -e "APP_I18N_SECTIONS" -e "extensionIconKeys" -- ui/js/desktop/core
```
Expected:
- Every symbol reports `risk` LOW or MEDIUM. The precedent for the ECalc and Chibi Sensei registrations is MEDIUM. Report the callers, processes and risk level for each.
- On HIGH or CRITICAL for any symbol: stop and report. Edit nothing.
- `risk: UNKNOWN` or "not found" is unresolved, not low. Confirm it with `git grep -n "<symbol>(" -- ui/js/desktop` and check that the callers are the shell's own paths (window open, routing, file open, Open with). Report what you found.
- `git grep` lists the three constants only in `module-loader.js` and `desktop-foundation.js`. These are object literals, so the graph has no callers for them; this task adds entries only.

- [ ] **Step 5: Register the assets and the i18n section in the module loader**

Edit: `ui/js/desktop/core/module-loader.js`
Old:
```js
        },
        homedash: {
```
New:
```js
        },
        wasbas: { styles: appStyles('/css/desktop-app-wasbas.css'), scripts: ['/js/desktop/apps/wasbas/wasbas-lang.js', '/js/desktop/apps/wasbas/wasbas-editor.js', '/js/desktop/apps/wasbas/wasbas-check.js', '/js/desktop/apps/wasbas/wasbas-run.js', '/js/desktop/apps/wasbas/wasbas-project.js', '/js/desktop/apps/wasbas/wasbas-console.js', '/js/desktop/apps/wasbas/wasbas-examples.js', '/js/desktop/apps/wasbas/wasbas.js'] },
        homedash: {
```

Edit: `ui/js/desktop/core/module-loader.js`
Old:
```js
        'chibi-sensei': ['chibi_sensei'],
```
New:
```js
        'chibi-sensei': ['chibi_sensei'],
        wasbas: ['wasbas'],
```

- [ ] **Step 6: Add the icon key and the global name**

Edit: `ui/js/desktop/core/desktop-foundation.js`
Old:
```js
        scad: 'openscad',
        go: 'go',
```
New:
```js
        scad: 'openscad',
        go: 'go',
        bas: 'code',
```

Edit: `ui/js/desktop/core/desktop-foundation.js`
Old:
```js
            'chibi-sensei': 'ChibiSenseiApp',
            tresor: 'TresorApp',
```
New:
```js
            'chibi-sensei': 'ChibiSenseiApp',
            wasbas: 'WasBasApp',
            tresor: 'TresorApp',
```

- [ ] **Step 7: Add the routing branch**

Edit: `ui/js/desktop/core/menus-and-routing.js`
Old:
```js
                return window.ECalcApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t }));
            }
        }
        if (appId === 'unkernel') {
```
New:
```js
                return window.ECalcApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t }));
            }
        }
        if (appId === 'wasbas') {
            if (!window.WasBasApp) {
                window.AuraDesktopModules.loadAppScript('wasbas').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.WasBasApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, t, api, readonly: desktopReadonly(), notify: showDesktopNotification,
                lang: String(window.SYSTEM_LANG || document.documentElement.lang || 'en').slice(0, 2).toLowerCase(),
                isActive: () => state.activeWindowId === id,
                setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                openApp, confirmDialog, promptDialog,
                updateWindowContext: (winId, patch) => { updateWindowContext(winId, patch); scheduleSessionPersist(); }
            }));
        }
        if (appId === 'unkernel') {
```

- [ ] **Step 8: Add the window presets and the reuse branch**

Edit: `ui/js/desktop/core/window-shell-runtime.js`
Old:
```js
            'chibi-sensei': { width: 1280, height: 820 },
            tresor: { width: 1060, height: 700 },
```
New:
```js
            'chibi-sensei': { width: 1280, height: 820 },
            wasbas: { width: 1280, height: 820 },
            tresor: { width: 1060, height: 700 },
```

Edit: `ui/js/desktop/core/window-shell-runtime.js`
Old:
```js
        if (appId === 'chibi-sensei') return { width: 900, height: 600 };
```
New:
```js
        if (appId === 'chibi-sensei') return { width: 900, height: 600 };
        if (appId === 'wasbas') return { width: 900, height: 560 };
```

Edit: `ui/js/desktop/core/window-shell-runtime.js`
Old:
```js
            if (appId === 'ecalc' && context && context.launch && window.ECalcApp && typeof window.ECalcApp.launch === 'function') window.ECalcApp.launch(existing.id, context.launch);
```
New:
```js
            if (appId === 'ecalc' && context && context.launch && window.ECalcApp && typeof window.ECalcApp.launch === 'function') window.ECalcApp.launch(existing.id, context.launch);
            if (appId === 'wasbas' && context && context.path != null && window.WasBasApp && typeof window.WasBasApp.open === 'function') window.WasBasApp.open(existing.id, { path: context.path });
```

- [ ] **Step 9: Route `.bas` files to WasBas (default app, Open with, Files window)**

Edit: `ui/js/desktop/core/session-runtime.js`
Old:
```js
        const mapped = map[normalized] || (normalized === 'lyl' ? 'layerling' : '');
```
New:
```js
        const mapped = map[normalized] || (normalized === 'lyl' ? 'layerling' : normalized === 'bas' ? 'wasbas' : '');
```

Edit: `ui/js/desktop/core/file-associations-runtime.js`
Old:
```js
        } else if (/\.lyl$/i.test(name)) {
```
New:
```js
        } else if (/\.bas$/i.test(name)) {
            add('wasbas', 'desktop.app_wasbas');
            add('code-studio', 'desktop.app_code_studio');
            add('editor', 'desktop.app_editor');
        } else if (/\.lyl$/i.test(name)) {
```

Edit: `ui/js/desktop/apps/editor-filemenu.js`
Old:
```js
                    if (/\.aurasynth$/i.test(entry.name || entry.path)) return openApp('synth-studio', { path: entry.path });
```
New:
```js
                    if (/\.aurasynth$/i.test(entry.name || entry.path)) return openApp('synth-studio', { path: entry.path });
                    if (/\.bas$/i.test(entry.name || entry.path)) return openApp((typeof defaultAppForExtension === 'function' && defaultAppForExtension('bas')) || 'wasbas', { path: entry.path });
```

This Old block is the 20-space line in the Files window's `openFile`. The 8-space `.aurasynth` line in `openDesktopFileEntry` does not match it and stays unchanged. That path already asks `defaultAppForExtension` first, which now answers `wasbas` for `.bas`.

- [ ] **Step 10: Rebuild the main bundle and check it**

```bash
npm run build:ui
npm run check:ui
git status --short -- ui/js ui/css scripts
```
Expected:
- `npm run build:ui` prints `Built …` lines, including `Built ui/js/desktop/bundles/main.bundle.js (… parts)`, and exits 0.
- `npm run check:ui` prints only `Checked …` lines and exits 0.
- `git status` lists exactly these eight paths:
```
 M ui/js/desktop/apps/editor-filemenu.js
 M ui/js/desktop/bundles/main.bundle.js
 M ui/js/desktop/core/desktop-foundation.js
 M ui/js/desktop/core/file-associations-runtime.js
 M ui/js/desktop/core/menus-and-routing.js
 M ui/js/desktop/core/module-loader.js
 M ui/js/desktop/core/session-runtime.js
 M ui/js/desktop/core/window-shell-runtime.js
```
- If any other bundle or file changed, an input drifted: stop and report. Do not commit or restore files this task did not write.

- [ ] **Step 11: Run the tests and watch them pass**

```bash
go test ./ui -run 'TestDesktopWasBasRegistration' -count=1 -v
go test ./ui -run '(?i)(WasBas|LineBudget|HardcodedUIToasts|NoLiteralTranslationFallbacks|DesktopAppMaterials|DesktopModuleLoader)' -count=1
```
Expected:
- `--- PASS: TestDesktopWasBasRegistration`.
- `ok  	aurago/ui` for the second command.
- If `TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget` names `js/desktop/core/module-loader.js`, stop and report BLOCKED (Step 1 should have caught it). Fix nothing here.

- [ ] **Step 12: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): register the WasBas app in the desktop shell" -- ui/js/desktop/core/module-loader.js ui/js/desktop/core/desktop-foundation.js ui/js/desktop/core/menus-and-routing.js ui/js/desktop/core/window-shell-runtime.js ui/js/desktop/core/session-runtime.js ui/js/desktop/core/file-associations-runtime.js ui/js/desktop/apps/editor-filemenu.js ui/js/desktop/bundles/main.bundle.js ui/desktop_wasbas_registration_test.go
```
Expected:
- `detect-changes` lists only the edited shell functions and constants plus the new test, with `partial` and `truncated` false. If either is true, re-run it before committing.
- The helper reports one commit containing exactly the nine listed paths.

### Task D8: App root (`wasbas.js`)

**Files:**
- Create: `ui/js/desktop/apps/wasbas/wasbas.js`
- Modify: `ui/desktop_wasbas_registration_test.go` (adds `TestWasBasAppRootContract`)

- [ ] **Step 1: Write the failing contract test**

Edit: `ui/desktop_wasbas_registration_test.go`
Old:
```go
	if count != 16 {
		t.Errorf("found %d desktop locale files, want 16", count)
	}
}
```
New:
```go
	if count != 16 {
		t.Errorf("found %d desktop locale files, want 16", count)
	}
}

// The app root (Part 0 section 8.5) publishes exactly window.WasBasApp = { render, dispose, open }. It reads the five
// IDE factories without publishing anything on window.WasBasIDE and always sends entry "" (section 8.6). It stores the
// open project as the window context path (P2-12) and exposes the run state that the browser smoke test reads.
func TestWasBasAppRootContract(t *testing.T) {
	src := wasbasRegRead(t, "js/desktop/apps/wasbas/wasbas.js")
	if n := strings.Count(src, "window.WasBasApp = "); n != 1 {
		t.Errorf("wasbas.js assigns window.WasBasApp %d times, want exactly once", n)
	}
	for _, marker := range []string{
		"const IDE = window.WasBasIDE = window.WasBasIDE || {};",
		"window.WasBasApp = { render, dispose, open };",
		"const PROFILE_KEY = 'aurago.wasbas.profile.v1';",
		"const LAST_PROJECT_KEY = 'aurago.wasbas.lastProject.v1';",
		"IDE.createProjects({ api, t, readonly })",
		"IDE.createConsole(nodes['console-host'], { t, onJump: jumpTo })",
		"IDE.createExamples(nodes['examples-host'], {",
		"IDE.createRunner({ host: nodes.runner, api, t, onStdout, onStatus, onExit, onShortcut, onBuild })",
		"IDE.createEditor(host, {",
		"getFiles: projectFiles,",
		"return { files: state.buffers.map(buf => ({ path: buf.path, text: buf.text })), entry: '' };",
		"await runner.run({ files: request.files, entry: '', profile });",
		"ctx.updateWindowContext(windowId, { path: location });",
		"ctx.setWindowBeforeClose(windowId, confirmClose);",
		"root.dataset.runState = value;",
		"root.dataset.lastExit = String(info.status || '');",
		"root.dataset.runReplaced = info.replaced ? 'true' : 'false';",
		"root.dataset.exitSeq = String(state.exitSeq);",
		"root.dataset.project = projectLocation(state.project);",
		"host.dataset.editor !== 'failed'",
	} {
		if !strings.Contains(src, marker) {
			t.Errorf("wasbas.js lacks %q", marker)
		}
	}
	if m := regexp.MustCompile(`\bIDE\.[A-Za-z]+\s*=[^=]`).FindString(src); m != "" {
		t.Errorf("wasbas.js publishes %q on window.WasBasIDE; the app root only reads the factories", m)
	}
	if lines := strings.Count(src, "\n"); lines >= 1100 {
		t.Errorf("wasbas.js has %d lines, want < 1100", lines)
	}
}
```

- [ ] **Step 2: Run the test and watch it fail**

```bash
go test ./ui -run 'TestWasBasAppRootContract' -count=1
```
Expected: `--- FAIL: TestWasBasAppRootContract` with `read js/desktop/apps/wasbas/wasbas.js:` and a "file not found" error.

- [ ] **Step 3: Write the app root**

File: `ui/js/desktop/apps/wasbas/wasbas.js`
```js
// WasBas IDE app root (P2 Part 0 section 8.5). window.WasBasApp ({ render, dispose, open }) builds one IDE per
// desktop window: the toolbar, the projects and examples panel, the editor with file tabs, the runner pane and the
// bottom panel (Console, Problems, Output). The root only reads the factories that the other WasBas scripts publish
// on window.WasBasIDE (createProjects, createConsole, createExamples, createRunner, createEditor). It owns the open
// project, the unsaved-changes guard and the window context path that session restore reopens (P2-12). Check and
// build always send every project file with entry "" (section 8.6), so the P1 entry rule picks the entry file.
// Classic script; publishes window.WasBasApp only.
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};

    const PROFILE_KEY = 'aurago.wasbas.profile.v1';
    const LAST_PROJECT_KEY = 'aurago.wasbas.lastProject.v1';
    const PROFILES = ['debug', 'ide', 'release'];
    const MANIFEST = 'wasbas.json';
    const FLASH_MS = 4000;
    const BAS_RE = /\.bas$/i;
    // The fixed nodes of the markup, looked up once before the panels render their own data-wb hooks.
    const NODE_NAMES = [
        'run', 'stop', 'restart', 'profile', 'format', 'save', 'fullscreen', 'project-name', 'message', 'cursor', 'status',
        'projects', 'projects-empty', 'new-project', 'examples-host', 'tabs', 'new-file', 'editor', 'editor-empty', 'runner',
        'console-host'
    ];
    const instances = new Map();
    let uidCounter = 0;

    // 16 x 16 glyphs, drawn with currentColor (.wb-glyph).
    const ICONS = {
        run: '<path d="M4.5 2.75v10.5L13 8z"/>',
        stop: '<rect x="3.5" y="3.5" width="9" height="9" rx="1.5"/>',
        restart: '<path d="M8 2.5a5.5 5.5 0 1 0 5.45 6.25h-1.52A4 4 0 1 1 8 4v2l3-2.75L8 .5z"/>',
        format: '<path d="M2 2.5h12V4H2zm3 3.5h9v1.5H5zm0 3.5h9V11H5zM2 13h12v1.5H2z"/>',
        save: '<path fill-rule="evenodd" d="M2.5 2h8.8L14 4.7v8.8a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5v-11a.5.5 0 0 1 .5-.5zm2 1.5V6h6V3.5zM8 8.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>',
        fullscreen: '<path d="M2 2h4.5v1.5h-3v3H2zm7.5 0H14v4.5h-1.5v-3h-3zM2 9.5h1.5v3h3V14H2zm10.5 0H14V14H9.5v-1.5h3z"/>',
        plus: '<path d="M7.25 2.5h1.5v4.75h4.75v1.5H8.75v4.75h-1.5V8.75H2.5v-1.5h4.75z"/>'
    };

    // fill replaces {name} and {{name}} placeholders; the desktop t() returns the key itself for a missing key.
    function fill(text, vars) {
        let out = String(text == null ? '' : text);
        if (!vars) return out;
        Object.keys(vars).forEach(name => {
            const value = String(vars[name] == null ? '' : vars[name]);
            out = out.split('{{' + name + '}}').join(value).split('{' + name + '}').join(value);
        });
        return out;
    }

    function escapeHTML(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    function glyph(name) {
        return '<svg class="wb-glyph" viewBox="0 0 16 16" aria-hidden="true" focusable="false">' + ICONS[name] + '</svg>';
    }

    function readStore(key) {
        try {
            return window.localStorage.getItem(key) || '';
        } catch (err) {
            return '';
        }
    }

    function writeStore(key, value) {
        try {
            if (value) window.localStorage.setItem(key, value);
            else window.localStorage.removeItem(key);
        } catch (err) {
            // Storage may be unavailable (private mode, quota); the IDE works without it.
        }
    }

    function basename(path) {
        const text = String(path || '');
        return text.slice(text.lastIndexOf('/') + 1);
    }

    function joinPath(dir, rel) {
        return dir ? dir + '/' + rel : String(rel || '');
    }

    function isBas(path) {
        return BAS_RE.test(String(path || ''));
    }

    function isAbort(err) {
        return !!err && err.name === 'AbortError';
    }

    function errorText(err) {
        if (!err) return '';
        const body = err.body && typeof err.body === 'object' ? err.body : null;
        return String((body && (body.message || body.error)) || err.message || err);
    }

    function createApp(container, windowId, context) {
        const ctx = context || {};
        const api = ctx.api;
        const esc = typeof ctx.esc === 'function' ? ctx.esc : escapeHTML;
        const t = (key, vars) => fill(typeof ctx.t === 'function' ? ctx.t(key, vars) : key, vars);
        const readonly = !!ctx.readonly;
        const lang = typeof ctx.lang === 'string' && ctx.lang ? ctx.lang : 'en';
        const util = IDE.projectUtil || {};
        const uid = 'wb-app-' + (++uidCounter);
        const state = {
            project: null, // {root, single, preview, entry, title}
            buffers: [], // [{path, text, saved, version}]; a buffer is dirty while text !== saved
            current: '',
            token: 0, // bumped by every open, so the answer of an older open is dropped
            lastRunKey: '',
            exitSeq: 0,
            projectList: [],
            editorReady: false,
            editorFailed: false,
            flashTimer: 0,
            disposed: false
        };
        let editor = null;

        const root = document.createElement('div');
        root.className = 'wb-app';
        root.dataset.wb = 'app';
        root.dataset.runState = 'idle';
        root.dataset.lastExit = '';
        root.dataset.exitSeq = '0';
        root.dataset.runReplaced = 'false';
        root.dataset.project = '';
        root.innerHTML = markup();
        container.innerHTML = '';
        container.appendChild(root);
        const nodes = {};
        NODE_NAMES.forEach(name => {
            nodes[name] = root.querySelector('[data-wb="' + name + '"]');
        });

        const projects = IDE.createProjects({ api, t, readonly });
        const consolePanel = IDE.createConsole(nodes['console-host'], { t, onJump: jumpTo });
        const examples = IDE.createExamples(nodes['examples-host'], {
            api, t, lang, readonly,
            onOpen: detail => act(() => openExample(detail))
        });
        const runner = IDE.createRunner({ host: nodes.runner, api, t, onStdout, onStatus, onExit, onShortcut, onBuild });

        // ---- Markup ----

        function toolButton(name, label, title, icon, variant) {
            return '<button type="button" class="wb-btn" data-wb="' + name + '"' + (variant ? ' data-variant="' + variant + '"' : '') +
                ' title="' + esc(title) + '">' + glyph(icon) + '<span>' + esc(label) + '</span></button>';
        }

        function iconButton(name, label) {
            return '<button type="button" class="wb-icon-btn" data-wb="' + name + '" title="' + esc(label) + '" aria-label="' + esc(label) + '">' +
                glyph('plus') + '</button>';
        }

        function markup() {
            const options = PROFILES.map(p => '<option value="' + p + '">' + esc(t('wasbas.toolbar.profile_' + p)) + '</option>').join('');
            return '<div class="wb-toolbar" role="toolbar" aria-label="' + esc(t('wasbas.app.title')) + '">' +
                toolButton('run', t('wasbas.toolbar.run'), t('wasbas.toolbar.run_title'), 'run', 'primary') +
                toolButton('stop', t('wasbas.toolbar.stop'), t('wasbas.toolbar.stop_title'), 'stop') +
                toolButton('restart', t('wasbas.toolbar.restart'), t('wasbas.toolbar.restart_title'), 'restart') +
                '<label class="wb-field"><span class="wb-sr">' + esc(t('wasbas.toolbar.profile')) + '</span>' +
                '<select class="wb-select" data-wb="profile" title="' + esc(t('wasbas.toolbar.profile')) + '">' + options + '</select></label>' +
                '<span class="wb-sep" aria-hidden="true"></span>' +
                toolButton('format', t('wasbas.toolbar.format'), t('wasbas.toolbar.format_title'), 'format') +
                toolButton('save', t('wasbas.toolbar.save'), t('wasbas.toolbar.save_title'), 'save') +
                toolButton('fullscreen', t('wasbas.toolbar.fullscreen'), t('wasbas.toolbar.fullscreen_title'), 'fullscreen') +
                '<span class="wb-fill"></span>' +
                '<span class="wb-project-name" data-wb="project-name"></span>' +
                '<span class="wb-flash" data-wb="message" role="status" aria-live="polite"></span>' +
                '<span class="wb-cursor" data-wb="cursor"></span>' +
                '<span class="wb-run-status" data-wb="status" data-state="idle">' + esc(t('wasbas.run.idle')) + '</span>' +
                '</div>' +
                '<p class="wb-readonly" role="note"' + (readonly ? '' : ' hidden') + '>' + esc(t('wasbas.app.readonly')) + '</p>' +
                '<div class="wb-body">' +
                '<aside class="wb-side">' +
                '<section class="wb-side-section" aria-labelledby="' + uid + '-projects">' +
                '<div class="wb-side-head"><h2 class="wb-side-title" id="' + uid + '-projects">' + esc(t('wasbas.project.heading')) + '</h2>' +
                iconButton('new-project', t('wasbas.project.new')) + '</div>' +
                '<ul class="wb-list" data-wb="projects" aria-labelledby="' + uid + '-projects"></ul>' +
                '<p class="wb-side-note" data-wb="projects-empty">' + esc(t('wasbas.project.empty')) + '</p>' +
                '</section>' +
                '<section class="wb-side-section" data-wb="examples-host"></section>' +
                '</aside>' +
                '<div class="wb-main">' +
                '<div class="wb-tabs-row"><div class="wb-tabs" role="tablist" data-wb="tabs" aria-label="' + esc(t('wasbas.app.title')) + '"></div>' +
                iconButton('new-file', t('wasbas.project.new_file')) + '</div>' +
                '<div class="wb-editor-host" data-wb="editor" hidden></div>' +
                '<div class="wb-empty" data-wb="editor-empty">' + esc(t('wasbas.app.loading')) + '</div>' +
                '</div>' +
                '<div class="wb-runner-pane" data-wb="runner"></div>' +
                '</div>' +
                '<div data-wb="console-host"></div>';
        }

        // ---- Buffers, tabs and the editor ----

        function findBuffer(path) {
            return state.buffers.find(buf => buf.path === path) || null;
        }

        function dirtyBuffers() {
            return state.buffers.filter(buf => buf.text !== buf.saved);
        }

        // syncCurrent copies the editor text into the current buffer. onChange keeps it current; this is the safety net.
        function syncCurrent() {
            if (!editor || !state.current || editor.getPath() !== state.current) return;
            const buf = findBuffer(state.current);
            if (buf) buf.text = editor.getText();
        }

        // projectFiles is the editor's getFiles and the run request: every file of the project, entry always ''.
        function projectFiles() {
            syncCurrent();
            return { files: state.buffers.map(buf => ({ path: buf.path, text: buf.text })), entry: '' };
        }

        function startEditor() {
            const host = nodes.editor;
            let pending;
            try {
                if (typeof IDE.createEditor !== 'function') throw new Error('WasBasIDE.createEditor is missing');
                pending = IDE.createEditor(host, {
                    t, api, readonly: false, lang,
                    getFiles: projectFiles,
                    onChange,
                    onDiagnostics: list => {
                        if (!state.disposed) consolePanel.showProblems(Array.isArray(list) ? list : []);
                    },
                    onCursor,
                    onRequestRun: () => act(runProgram)
                });
            } catch (err) {
                pending = Promise.reject(err);
            }
            Promise.resolve(pending).then(onEditorReady, onEditorFailed);
        }

        function onEditorReady(handle) {
            if (state.disposed) {
                if (handle && typeof handle.destroy === 'function') handle.destroy();
                return;
            }
            editor = handle;
            state.editorReady = true;
            if (state.current) showBuffer(state.current);
            updateEmpty();
            syncButtons();
        }

        // A failed editor leaves the rest of the IDE usable: projects, examples and Run work on the loaded files.
        function onEditorFailed(err) {
            if (state.disposed) return;
            state.editorFailed = true;
            const host = nodes.editor;
            if (host.dataset.editor !== 'failed') {
                host.innerHTML = '<p class="wb-editor-error" role="alert">' + esc(t('wasbas.editor.load_failed')) + '</p>';
                host.dataset.editor = 'failed';
            }
            console.warn('WasBas: the editor could not be loaded', err);
            updateEmpty();
            syncButtons();
        }

        function onChange(text) {
            if (state.disposed || !editor) return;
            const buf = findBuffer(state.current);
            if (!buf || editor.getPath() !== buf.path) return;
            buf.text = String(text == null ? '' : text);
            updateTabDirty(buf);
            syncButtons();
        }

        function onCursor(pos) {
            if (state.disposed || !pos) return;
            nodes.cursor.textContent = t('wasbas.app.cursor', { line: pos.line, col: pos.col });
        }

        function showBuffer(path) {
            if (state.disposed) return;
            syncCurrent();
            const buf = findBuffer(path);
            if (!buf) return;
            state.current = buf.path;
            if (editor) {
                editor.setText(buf.text, buf.path);
                Promise.resolve(editor.check()).catch(() => {});
            }
            renderTabs();
            updateEmpty();
            syncButtons();
        }

        function renderTabs() {
            nodes.tabs.innerHTML = state.buffers.filter(buf => isBas(buf.path)).map(buf => {
                const dirty = buf.text !== buf.saved;
                const selected = buf.path === state.current;
                return '<button type="button" class="wb-tab" role="tab" data-wb="tab" data-path="' + esc(buf.path) + '" data-dirty="' + dirty +
                    '" aria-selected="' + selected + '" tabindex="' + (selected ? '0' : '-1') + '" title="' +
                    esc(dirty ? t('wasbas.app.unsaved_tab', { path: buf.path }) : buf.path) + '"><span class="wb-tab-label">' +
                    esc(basename(buf.path)) + '</span></button>';
            }).join('');
        }

        function updateTabDirty(buf) {
            const tab = Array.from(nodes.tabs.querySelectorAll('[data-wb="tab"]')).find(el => el.dataset.path === buf.path);
            const dirty = String(buf.text !== buf.saved);
            if (!tab || tab.dataset.dirty === dirty) return;
            tab.dataset.dirty = dirty;
            tab.title = dirty === 'true' ? t('wasbas.app.unsaved_tab', { path: buf.path }) : buf.path;
        }

        // moveTab answers ArrowLeft and ArrowRight on a focused tab (roving tabindex).
        function moveTab(path, step) {
            const paths = state.buffers.filter(buf => isBas(buf.path)).map(buf => buf.path);
            if (!paths.length) return;
            const next = paths[(paths.indexOf(path) + step + paths.length) % paths.length];
            showBuffer(next);
            const tab = Array.from(nodes.tabs.querySelectorAll('[data-wb="tab"]')).find(el => el.dataset.path === next);
            if (tab) tab.focus();
        }

        function updateEmpty() {
            const showEditor = state.editorFailed || (state.editorReady && !!state.current);
            nodes.editor.hidden = !showEditor;
            nodes['editor-empty'].hidden = showEditor;
            nodes['editor-empty'].textContent = state.editorReady || state.editorFailed ? t('wasbas.app.no_project') : t('wasbas.app.loading');
        }

        function syncButtons() {
            if (state.disposed) return;
            const p = state.project;
            const running = runner.isRunning() || root.dataset.runState !== 'idle';
            const hasBas = state.buffers.some(buf => isBas(buf.path));
            nodes.run.disabled = !hasBas;
            nodes.restart.disabled = !hasBas;
            nodes.stop.disabled = !running;
            nodes.format.disabled = !editor || !state.current;
            nodes.save.disabled = readonly || !p || !!p.preview || !dirtyBuffers().length;
            nodes['new-file'].disabled = readonly || !p || !!p.single || !!p.preview;
            nodes['new-project'].disabled = readonly;
        }

        // ---- Runner ----

        function onStdout(text) {
            if (!state.disposed) consolePanel.appendStdout(text);
        }

        function onStatus(next) {
            if (state.disposed) return;
            const value = typeof next === 'string' && next ? next : 'idle';
            root.dataset.runState = value;
            consolePanel.setStatus(value);
            nodes.status.dataset.state = value;
            nodes.status.textContent = t('wasbas.run.' + value);
            syncButtons();
        }

        // onExit runs after the runner's own onStatus('idle'). lastExit and runReplaced are set before exitSeq moves,
        // so a reader that waits for exitSeq sees the matching exit.
        function onExit(exit) {
            if (state.disposed) return;
            const info = exit || {};
            consolePanel.showExit(info);
            root.dataset.lastExit = String(info.status || '');
            root.dataset.runReplaced = info.replaced ? 'true' : 'false';
            state.exitSeq += 1;
            root.dataset.exitSeq = String(state.exitSeq);
            onStatus('idle');
        }

        function onBuild(info) {
            if (state.disposed || !info) return;
            consolePanel.showBuild(info);
            if (info.ok === false) consolePanel.showProblems(Array.isArray(info.diagnostics) ? info.diagnostics : []);
        }

        // F5 and Shift+F5 pressed inside the runner frame.
        function onShortcut(key) {
            act(key === 'Shift+F5' ? stopRun : runProgram);
        }

        function currentProfile() {
            const value = nodes.profile.value;
            return PROFILES.indexOf(value) >= 0 ? value : 'ide';
        }

        function runKey(files, profile) {
            return profile + '\n' + JSON.stringify(files);
        }

        async function runProgram() {
            if (state.disposed || !state.project) return;
            const request = projectFiles();
            if (!request.files.some(file => isBas(file.path))) return;
            const profile = currentProfile();
            consolePanel.clear();
            consolePanel.selectTab('console');
            state.lastRunKey = runKey(request.files, profile);
            try {
                await runner.run({ files: request.files, entry: '', profile });
            } catch (err) {
                if (!state.disposed) notifyError(t('wasbas.app.run_failed', { error: errorText(err) }));
            }
            syncButtons();
        }

        // Restart reruns the last request when nothing changed since; otherwise it is a fresh Run.
        async function restartProgram() {
            if (state.disposed || !state.project) return;
            const request = projectFiles();
            if (!state.lastRunKey || state.lastRunKey !== runKey(request.files, currentProfile())) return runProgram();
            consolePanel.clear();
            consolePanel.selectTab('console');
            try {
                await runner.restart();
            } catch (err) {
                if (!state.disposed) notifyError(t('wasbas.app.run_failed', { error: errorText(err) }));
            }
        }

        async function stopRun() {
            if (!state.disposed) await runner.stop();
        }

        // ---- Projects ----

        function projectLocation(p) {
            if (!p || p.preview) return '';
            return p.single ? joinPath(p.root, p.entry) : p.root;
        }

        // pickEntry chooses the file the editor shows first: the store's entry, the manifest entry, src/main.bas,
        // main.bas, then the first .bas file. The build does not use it (entry is always '').
        function pickEntry(entry) {
            const bas = state.buffers.filter(buf => isBas(buf.path)).map(buf => buf.path);
            if (entry && bas.indexOf(entry) >= 0) return entry;
            const manifest = findBuffer(MANIFEST);
            if (manifest) {
                try {
                    const named = JSON.parse(manifest.text).entry;
                    if (typeof named === 'string' && bas.indexOf(named) >= 0) return named;
                } catch (err) {
                    // A broken manifest is reported by the live check.
                }
            }
            if (bas.indexOf('src/main.bas') >= 0) return 'src/main.bas';
            if (bas.indexOf('main.bas') >= 0) return 'main.bas';
            return bas.length ? bas[0] : '';
        }

        function loadProject(project, files) {
            state.project = project;
            state.buffers = (Array.isArray(files) ? files : []).map(file => ({
                path: String(file.path || ''),
                text: String(file.text == null ? '' : file.text),
                saved: String(file.text == null ? '' : file.text),
                version: file.version == null ? '' : file.version
            })).filter(buf => buf.path);
            state.current = '';
            state.lastRunKey = '';
            project.entry = pickEntry(project.entry);
            if (editor) editor.setText('', ''); // park the old file, so the new project starts with fresh editor states
            consolePanel.showProblems([]);
            setProjectLabel();
            markCurrentProject();
            if (project.entry) {
                showBuffer(project.entry);
            } else {
                renderTabs();
                updateEmpty();
                syncButtons();
            }
        }

        function setProjectLabel() {
            const p = state.project;
            let text = '';
            if (p && p.preview) text = t('wasbas.app.preview', { name: p.title });
            else if (p && p.single) text = t('wasbas.app.single_file', { name: p.title });
            else if (p) text = p.title;
            nodes['project-name'].textContent = text;
            nodes['project-name'].title = projectLocation(p) || text;
            root.dataset.project = projectLocation(state.project);
        }

        async function refreshProjects() {
            let list = [];
            try {
                list = await projects.list();
            } catch (err) {
                list = [];
            }
            if (state.disposed) return;
            state.projectList = Array.isArray(list) ? list : [];
            nodes.projects.innerHTML = state.projectList.map(item => '<li><button type="button" class="wb-item" data-wb="project" data-root="' +
                esc(item.path) + '" title="' + esc(item.path) + '"><span class="wb-item-title">' + esc(item.name) + '</span></button></li>').join('');
            nodes['projects-empty'].hidden = state.projectList.length > 0;
            markCurrentProject();
        }

        function markCurrentProject() {
            const p = state.project;
            const current = p && !p.single && !p.preview ? p.root : '';
            nodes.projects.querySelectorAll('[data-wb="project"]').forEach(item => {
                if (current && item.dataset.root === current) item.setAttribute('aria-current', 'true');
                else item.removeAttribute('aria-current');
            });
        }

        // openPath opens a WasBas/<name> folder, its wasbas.json, or any .bas file (a one-file project, P2-14).
        async function openPath(target, options) {
            const o = options || {};
            const path = typeof target === 'string' ? target.trim() : '';
            if (state.disposed || !path) return false;
            if (o.ask !== false && !(await confirmDiscard('wasbas.app.switch_unsaved'))) return false;
            const token = ++state.token;
            let opened;
            try {
                opened = await projects.open(path);
            } catch (err) {
                if (state.disposed || token !== state.token) return false;
                if (o.quiet) writeStore(LAST_PROJECT_KEY, '');
                else notifyError(t('wasbas.app.open_failed', { path, error: projectErrorText(err) }));
                return false;
            }
            if (state.disposed || token !== state.token) return false;
            const single = !!opened.single;
            loadProject({
                root: String(opened.root || ''),
                single,
                preview: false,
                entry: String(opened.entry || ''),
                title: basename(single ? opened.entry : opened.root)
            }, opened.files);
            if (opened.truncated) notify(t('wasbas.project.too_many', { limit: util.MAX_BAS || 200 }));
            const location = projectLocation(state.project);
            if (typeof ctx.updateWindowContext === 'function') ctx.updateWindowContext(windowId, { path: location });
            writeStore(LAST_PROJECT_KEY, location);
            return true;
        }

        async function newProject() {
            if (state.disposed || readonly || typeof ctx.promptDialog !== 'function') return;
            if (!(await confirmDiscard('wasbas.app.switch_unsaved'))) return;
            const base = t('wasbas.project.default_name');
            const suggestion = util.freeName(base, state.projectList.map(item => item.name)) || base;
            const answer = await ctx.promptDialog(t('wasbas.project.new_prompt'), suggestion);
            if (answer == null || state.disposed) return;
            try {
                const created = await projects.create(answer);
                if (state.disposed) return;
                await refreshProjects();
                if (await openPath(created.root, { ask: false })) flash(t('wasbas.project.created', { name: basename(created.root) }));
            } catch (err) {
                if (!state.disposed && !isAbort(err)) notifyError(projectErrorText(err));
            }
        }

        async function newFile() {
            const p = state.project;
            if (state.disposed || readonly || !p || p.single || p.preview || typeof ctx.promptDialog !== 'function') return;
            const taken = new Set(state.buffers.map(buf => buf.path.toLowerCase()));
            let suggestion = 'src/util.bas';
            for (let n = 2; taken.has(suggestion) && n < 100; n++) suggestion = 'src/util' + n + '.bas';
            const answer = await ctx.promptDialog(t('wasbas.project.new_file_prompt'), suggestion);
            if (answer == null || state.disposed || state.project !== p) return;
            const path = util.normalize(String(answer).trim());
            if (!util.validNewFile(path)) {
                notifyError(t('wasbas.project.bad_file'));
                return;
            }
            if (taken.has(path.toLowerCase())) {
                notifyError(t('wasbas.project.file_exists', { path }));
                return;
            }
            const text = "' " + basename(path) + '\n';
            try {
                const result = await projects.createFile(p.root, path, text);
                if (state.disposed || state.project !== p) return;
                const finalPath = result && result.path ? result.path : path;
                state.buffers.push({ path: finalPath, text, saved: text, version: result && result.version != null ? result.version : '' });
                showBuffer(finalPath);
                flash(t('wasbas.project.file_created', { path: finalPath }));
            } catch (err) {
                if (!state.disposed && !isAbort(err)) notifyError(projectErrorText(err));
            }
        }

        // An example is copied into a new project; a read-only workspace opens it as a preview that runs but cannot save.
        async function openExample(detail) {
            if (state.disposed || !detail || !Array.isArray(detail.files)) return;
            if (!(await confirmDiscard('wasbas.app.switch_unsaved'))) return;
            if (readonly) {
                state.token += 1;
                loadProject({ root: null, single: false, preview: true, entry: '', title: String(detail.title || detail.id || '') },
                    detail.files.map(file => ({ path: String(file.path || ''), text: String(file.text == null ? '' : file.text), version: '' })));
                return;
            }
            try {
                const copied = await projects.copyExample(detail);
                if (state.disposed) return;
                await refreshProjects();
                if (await openPath(copied.root, { ask: false })) notify(t('wasbas.examples.copied', { path: copied.root }));
            } catch (err) {
                if (!state.disposed && !isAbort(err)) notifyError(projectErrorText(err));
            }
        }

        // saveAll writes every dirty buffer with If-Match. A conflict answered with "keep both" saves under another
        // path; the buffer then stays dirty against its own file. A cancelled conflict also leaves the buffer dirty.
        async function saveAll() {
            const p = state.project;
            if (state.disposed || readonly || !p || p.preview) return;
            syncCurrent();
            const token = state.token;
            let complete = true;
            for (const buf of dirtyBuffers()) {
                const text = buf.text;
                try {
                    const result = await projects.save(p.root, buf.path, text, buf.version);
                    if (state.disposed || token !== state.token) return;
                    if (result && result.path && result.path !== buf.path) {
                        complete = false;
                        notify(t('wasbas.app.saved_copy', { path: joinPath(p.root, result.path) }));
                        continue;
                    }
                    buf.saved = text;
                    if (result && result.version != null) buf.version = result.version;
                } catch (err) {
                    if (state.disposed || token !== state.token) return;
                    complete = false;
                    if (isAbort(err)) continue;
                    notifyError(t('wasbas.app.save_failed', { error: projectErrorText(err) }));
                    break;
                }
            }
            if (complete) flash(t('wasbas.app.saved'));
            renderTabs();
            syncButtons();
        }

        // The editor shows its own notice (formatted, or fix the syntax errors first).
        async function formatCurrent() {
            if (state.disposed || !editor || !state.current) return;
            await editor.format();
            if (!state.disposed && editor) editor.focus();
        }

        function jumpTo(target) {
            if (state.disposed || !target || !editor) return;
            const file = String(target.file || '') || state.current;
            if (!findBuffer(file)) return;
            if (file !== state.current) showBuffer(file);
            editor.revealLine(target.line, target.col);
        }

        // ---- Messages and guards ----

        function projectErrorText(err) {
            const code = err && err.code;
            const vars = (err && err.vars) || {};
            if (code === 'readonly') return t('wasbas.app.readonly');
            if (code === 'bad_name') return t('wasbas.project.bad_name');
            if (code === 'exists') return t('wasbas.project.exists', { name: vars.name || '' });
            if (code === 'bad_path') return t('wasbas.project.bad_file');
            if (code === 'file_exists') return t('wasbas.project.file_exists', { path: vars.path || '' });
            return errorText(err);
        }

        function flash(text, kind) {
            const el = nodes.message;
            clearTimeout(state.flashTimer);
            el.textContent = String(text || '');
            el.title = el.textContent;
            if (kind) el.dataset.kind = kind;
            else delete el.dataset.kind;
            state.flashTimer = setTimeout(() => {
                el.textContent = '';
                el.title = '';
                delete el.dataset.kind;
            }, FLASH_MS);
        }

        function notify(message) {
            if (typeof ctx.notify === 'function') ctx.notify({ title: t('wasbas.app.title'), message });
        }

        function notifyError(message) {
            flash(message, 'error');
            notify(message);
        }

        async function confirmDiscard(key) {
            syncCurrent();
            if (!dirtyBuffers().length) return true;
            if (typeof ctx.confirmDialog !== 'function') return false;
            return !!(await ctx.confirmDialog(t('wasbas.app.unsaved_title'), t(key)));
        }

        // The window's beforeClose: a truthy answer lets the desktop close the window.
        async function confirmClose() {
            if (state.disposed) return true;
            syncCurrent();
            if (!dirtyBuffers().length || typeof ctx.confirmDialog !== 'function') return true;
            return !!(await ctx.confirmDialog(t('wasbas.app.unsaved_title'), t('wasbas.app.unsaved_message')));
        }

        // act runs one user action; an unexpected failure becomes a notice instead of an unhandled rejection.
        function act(fn) {
            return Promise.resolve().then(fn).catch(err => {
                if (state.disposed || isAbort(err)) return;
                notifyError(errorText(err));
            });
        }

        // ---- Events ----

        function onClick(event) {
            const target = event.target && event.target.closest ? event.target.closest('[data-wb]') : null;
            if (!target || target.disabled || state.disposed) return;
            if (target === nodes.run) act(runProgram);
            else if (target === nodes.stop) act(stopRun);
            else if (target === nodes.restart) act(restartProgram);
            else if (target === nodes.format) act(formatCurrent);
            else if (target === nodes.save) act(saveAll);
            else if (target === nodes.fullscreen) runner.fullscreen();
            else if (target === nodes['new-project']) act(newProject);
            else if (target === nodes['new-file']) act(newFile);
            else if (target.dataset.wb === 'project' && nodes.projects.contains(target)) act(() => openPath(target.dataset.root, { ask: true }));
            else if (target.dataset.wb === 'tab' && nodes.tabs.contains(target) && target.dataset.path !== state.current) showBuffer(target.dataset.path);
        }

        // The editor handles F5, F12 and Shift+Alt+F itself and marks them defaultPrevented; the root covers the rest of
        // the window.
        function onKeydown(event) {
            if (event.defaultPrevented || state.disposed) return;
            const mod = event.ctrlKey || event.metaKey;
            if (event.key === 'F5' && !mod && !event.altKey) {
                event.preventDefault();
                act(event.shiftKey ? stopRun : runProgram);
            } else if (mod && !event.altKey && !event.shiftKey && (event.key === 's' || event.key === 'S')) {
                event.preventDefault();
                act(saveAll);
            } else if (event.shiftKey && event.altKey && !mod && event.code === 'KeyF') {
                event.preventDefault();
                act(formatCurrent);
            } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && event.target && event.target.dataset &&
                event.target.dataset.wb === 'tab' && nodes.tabs.contains(event.target)) {
                event.preventDefault();
                moveTab(event.target.dataset.path, event.key === 'ArrowRight' ? 1 : -1);
            }
        }

        // start opens the launch path (file manager, agent, restored session), else the last project of this browser.
        async function start() {
            await refreshProjects();
            if (state.disposed) return;
            const launch = typeof ctx.path === 'string' ? ctx.path.trim() : '';
            const last = readStore(LAST_PROJECT_KEY);
            if (launch) await openPath(launch, { ask: false });
            else if (last) await openPath(last, { ask: false, quiet: true });
            if (state.disposed) return;
            updateEmpty();
            syncButtons();
        }

        function disposeApp() {
            if (state.disposed) return;
            state.disposed = true;
            state.token += 1;
            clearTimeout(state.flashTimer);
            if (typeof ctx.setWindowBeforeClose === 'function') ctx.setWindowBeforeClose(windowId, null);
            [runner, consolePanel, examples].forEach(part => {
                try {
                    if (part && typeof part.dispose === 'function') part.dispose();
                } catch (err) {
                    console.warn('WasBas: a panel failed to dispose', err);
                }
            });
            if (editor && typeof editor.destroy === 'function') {
                try {
                    editor.destroy();
                } catch (err) {
                    console.warn('WasBas: the editor failed to dispose', err);
                }
            }
            editor = null;
            root.remove();
        }

        const storedProfile = readStore(PROFILE_KEY);
        nodes.profile.value = PROFILES.indexOf(storedProfile) >= 0 ? storedProfile : 'ide';
        nodes.profile.addEventListener('change', () => writeStore(PROFILE_KEY, currentProfile()));
        root.addEventListener('click', onClick);
        root.addEventListener('keydown', onKeydown);
        if (typeof ctx.setWindowBeforeClose === 'function') ctx.setWindowBeforeClose(windowId, confirmClose);
        syncButtons();
        startEditor();
        act(() => examples.refresh());
        act(start);

        return {
            openPath: target => act(() => openPath(target, { ask: true })),
            dispose: disposeApp
        };
    }

    function render(container, windowId, ctx) {
        dispose(windowId);
        if (!container) return;
        instances.set(windowId, createApp(container, windowId, ctx));
    }

    function dispose(windowId) {
        const app = instances.get(windowId);
        if (!app) return;
        instances.delete(windowId);
        app.dispose();
    }

    // open answers the desktop's reuse branch: an already open WasBas window gets a new launch path.
    function open(windowId, launch) {
        const app = instances.get(windowId);
        if (app && launch && typeof launch.path === 'string' && launch.path) app.openPath(launch.path);
    }

    window.WasBasApp = { render, dispose, open };
})();
```

- [ ] **Step 4: Check the syntax and the line budget**

```bash
node --check ui/js/desktop/apps/wasbas/wasbas.js
wc -l < ui/js/desktop/apps/wasbas/wasbas.js
```
Expected: no output from `node --check`, and a line count below 1100 (833).

- [ ] **Step 5: Run the tests and watch them pass**

```bash
go test ./ui -run 'TestWasBasAppRootContract' -count=1 -v
go test ./ui -run '(?i)(WasBas|LineBudget|HardcodedUIToasts|NoLiteralTranslationFallbacks|StaticI18nKeysExistInEnglishBundle|ShippedWebAssetsLoadNothingExternal|DesktopAppMaterials)' -count=1
```
Expected:
- `--- PASS: TestWasBasAppRootContract`.
- In the second command every WasBas test passes, including `TestWasBasScriptKeysExist`, which now also scans `wasbas.js`.
- The only allowed failure is `TestFrontend_StaticI18nKeysExistInEnglishBundle`, and only for keys from `svg-magic.js` (a known foreign failure; report it, do not fix it). A key from any `wasbas*.js` file is a real failure.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): WasBas IDE app root" -- ui/js/desktop/apps/wasbas/wasbas.js ui/desktop_wasbas_registration_test.go
```
Expected:
- `detect-changes` lists only the new app root and the new test, with `partial` and `truncated` false. If either is true, re-run it.
- The helper reports one commit containing exactly the two listed paths.

### Task D9: Browser smoke test (exit criterion 1)

**Files:**
- Create: `internal/server/wasbas_app_browser_test.go`

- [ ] **Step 1: Write the browser smoke test**

File: `internal/server/wasbas_app_browser_test.go`
```go
package server

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"aurago/internal/desktop"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// TestWasBasAppBrowser is exit criterion 1 of WasBas P2 (Part 0 section 2). The real desktop shell and the real
// WasBas modules run in the installed Chrome. The workspace file routes, the WasBas routes and the sandboxed runner
// page come from the real server code. The test creates a project, types a program with an error, fixes it, runs it,
// starts an endless loop, clicks a window title bar during the loop, stops the loop and saves. Gated by
// AURAGO_RUN_BROWSER_SMOKE=1:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasAppBrowser -count=1 -timeout 15m

const (
	wbnbWin      = `.vd-window[data-app-id="wasbas"]`
	wbnbRoot     = wbnbWin + ` [data-wb="app"]`
	wbnbLoop     = "' Smoke\nPrint \"Looping\"\nDo: Loop\n"
	wbnbManifest = "{\n  \"entry\": \"src/main.bas\"\n}\n"
)

// wbnbRunState is the run state the app root exposes as data attributes.
type wbnbRunState struct {
	Run      string `json:"run"`
	Exit     string `json:"exit"`
	Seq      int    `json:"seq"`
	Replaced string `json:"replaced"`
}

func wbnbRead(t *testing.T, name string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "..", "ui", filepath.FromSlash(name)))
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func wbnbJS(s string) string {
	data, _ := json.Marshal(s)
	return string(data)
}

// wbnbWords merges the English desktop and WasBas words into one map.
func wbnbWords(t *testing.T) map[string]string {
	t.Helper()
	words := map[string]string{}
	for _, dir := range []string{"desktop", "wasbas"} {
		part := map[string]string{}
		if err := json.Unmarshal([]byte(wbnbRead(t, "lang/"+dir+"/en.json")), &part); err != nil {
			t.Fatal(err)
		}
		for key, value := range part {
			words[key] = value
		}
	}
	return words
}

// wbnbPage serves the desktop shell, the ui tree, the real workspace file routes and the real WasBas routes (check,
// build, format, reference, examples, runner page). It opens the page in the installed Chrome and returns it.
func wbnbPage(t *testing.T, s *Server) *rod.Page {
	t.Helper()
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(wbnbRead(t, "desktop.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	html = strings.Replace(html, "</body>", `<script>window.fixtureWords=`+wbnbRead(t, "lang/desktop/en.json")+`;window.t=(k,v)=>{let s=fixtureWords[k]||k;for(const [key,value] of Object.entries(v||{}))s=s.replaceAll('{{'+key+'}}',value).replaceAll('{'+key+'}',value);return s;};window.fixtureErrors=[];window.failedWasBas=[];addEventListener('error',e=>fixtureErrors.push(e.message));addEventListener('unhandledrejection',e=>fixtureErrors.push(String(e.reason)));window.WebSocket=class extends EventTarget{close(){}};</script><script src="/js/shared/lazy-assets.js"></script><script src="/js/desktop/core/module-loader.js"></script><script src="/audit-shell.js"></script></body>`, 1)
	shell := wbnbRead(t, "js/desktop/bundles/main.bundle.js")
	cut := strings.LastIndex(shell, "    ensureDesktopRadialMenuAnchor();")
	if cut < 0 {
		t.Fatal("startup seam missing in main.bundle.js")
	}
	shell = shell[:cut] + `window.auditTest={state,openApp,closeWindow};` + shell[cut:]
	settings := desktop.DesktopSettingDefaults()
	for key, value := range map[string]string{"windows.restore_session": "false", "windows.animations": "false", "pet.enabled": "false", "phone_gadget.enabled": "false", "desktop.show_widgets": "false"} {
		settings[key] = value
	}

	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.Dir(filepath.Join("..", "..", "ui"))))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, html)
	})
	mux.HandleFunc("/audit-shell.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, shell)
	})
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path == "/api/desktop/bootstrap" {
			_ = json.NewEncoder(w).Encode(map[string]any{"enabled": true, "builtin_apps": desktop.BuiltinApps(), "installed_apps": []any{}, "widgets": []any{}, "shortcuts": []any{}, "desktop_files": []any{}, "workspace": map[string]any{"readonly": false}, "settings": settings})
		} else {
			fmt.Fprint(w, `{"status":"ok","files":[],"pets":[],"settings":{},"enabled":false}`)
		}
	})
	mux.Handle("/api/desktop/files", handleDesktopFiles(s))
	mux.Handle("/api/desktop/file", handleDesktopFile(s))
	registerWasBasRoutes(mux, s)
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)

	chrome, ok := launcher.LookPath()
	if !ok {
		t.Skip("no Chrome or Chromium is installed")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Minute)
	t.Cleanup(cancel)
	l := launcher.New().Context(ctx).Bin(chrome).Headless(true).NoSandbox(true).Set("disable-gpu").Set("disable-dev-shm-usage")
	control, err := l.Launch()
	if err != nil {
		t.Skipf("the browser did not start: %v", err)
	}
	t.Cleanup(l.Cleanup)
	browser := rod.New().Context(ctx).ControlURL(control)
	if err := browser.Connect(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = browser.Close() })
	page := browser.MustPage().Timeout(11 * time.Minute)
	t.Cleanup(func() { _ = page.Close() })
	page.MustSetViewport(1280, 900, 1, false)
	page.MustNavigate(srv.URL + "/fixture").MustWaitLoad()
	page.MustWait(`()=>!!window.auditTest?.state.ws`)
	page.MustEval(`(words)=>Object.assign(fixtureWords, words)`, wbnbWords(t))
	// Record every failed request to the WasBas API and to the workspace file route (not the listing route, which
	// answers 400 by design for the missing WasBas folder before the first project exists).
	page.MustEval(`()=>{const real=window.fetch.bind(window);window.fetch=async(...args)=>{const url=String(args[0]&&args[0].url||args[0]);const mine=url.includes('/api/wasbas/')||/\/api\/desktop\/file(\?|$)/.test(url);try{const res=await real(...args);if(mine&&!res.ok)failedWasBas.push(res.status+' '+url);return res;}catch(e){if(mine)failedWasBas.push('network '+url+' '+e);throw e;}};}`)
	return page
}

// wbnbDump describes the visible state of the app for a failure message.
func wbnbDump(page *rod.Page) string {
	var state string
	_ = rod.Try(func() {
		state = page.Timeout(10*time.Second).MustEval(`(sel)=>{const root=document.querySelector(sel);const text=(root?root.innerText:'(no WasBas root)').replace(/\s+/g,' ').slice(0,2000);return JSON.stringify({errors:window.fixtureErrors,failed:window.failedWasBas,data:root?Object.assign({},root.dataset):null,app:text});}`, wbnbRoot).String()
	})
	return state
}

func wbnbWait(t *testing.T, page *rod.Page, step, expr string) {
	t.Helper()
	if err := rod.Try(func() { page.Timeout(90 * time.Second).MustWait(expr) }); err != nil {
		t.Fatalf("step %q did not happen: %v\nwaited for: %s\nstate: %s", step, err, expr, wbnbDump(page))
	}
}

// wbnbClick waits for a selector to exist and be enabled, then clicks it.
func wbnbClick(t *testing.T, page *rod.Page, step, selector string) {
	t.Helper()
	wbnbWait(t, page, step, `()=>{const e=document.querySelector(`+wbnbJS(selector)+`);return !!e&&!e.disabled;}`)
	page.MustEval(`(s)=>document.querySelector(s).click()`, selector)
}

// wbnbSetText replaces the editor text through a CodeMirror transaction marked as typing, so the app sees a user edit.
func wbnbSetText(t *testing.T, page *rod.Page, step, text string) {
	t.Helper()
	if err := rod.Try(func() {
		page.Timeout(30*time.Second).MustEval(`async(sel,text)=>{const {EditorView}=await import('/js/vendor/codemirror-bundle.esm.js');const view=EditorView.findFromDOM(document.querySelector(sel+' .cm-editor'));if(!view)throw new Error('no CodeMirror view');view.dispatch({changes:{from:0,to:view.state.doc.length,insert:text},userEvent:'input.type'});}`, wbnbWin, text)
	}); err != nil {
		t.Fatalf("step %q: setting the editor text failed: %v\nstate: %s", step, err, wbnbDump(page))
	}
}

func wbnbState(t *testing.T, page *rod.Page) wbnbRunState {
	t.Helper()
	raw := page.MustEval(`(sel)=>{const r=document.querySelector(sel);return JSON.stringify(r?{run:r.dataset.runState,exit:r.dataset.lastExit,seq:Number(r.dataset.exitSeq),replaced:r.dataset.runReplaced}:{});}`, wbnbRoot).String()
	var st wbnbRunState
	if err := json.Unmarshal([]byte(raw), &st); err != nil {
		t.Fatalf("read the run state %q: %v", raw, err)
	}
	return st
}

func TestWasBasAppBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas browser smoke test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	page := wbnbPage(t, s)

	// 1. Open WasBas and create the project "Smoke" through the New project dialog.
	page.MustEval(`()=>auditTest.openApp('wasbas')`)
	wbnbClick(t, page, "the new-project button is ready", wbnbWin+` [data-wb="new-project"]`)
	wbnbWait(t, page, "the project name dialog opens", `()=>!!document.querySelector('.vd-modal .vd-modal-input')`)
	page.MustEval(`()=>{const input=document.querySelector('.vd-modal .vd-modal-input');input.value='Smoke';document.querySelector('.vd-modal [type="submit"]').click();}`)

	// 2. The project opens with the template program in the editor.
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/Smoke'`)
	wbnbWait(t, page, "the editor shows the template", `()=>(document.querySelector(`+wbnbJS(wbnbWin+` .cm-content`)+`)?.textContent||'').includes('Hello, WasBas!')`)

	// 3. A program with an undeclared name: Problems shows WB2001 on line 3.
	wbnbSetText(t, page, "the program with an error is typed", "' Smoke\nPrint \"Hello, smoke\"\nPrint missing\n")
	wbnbWait(t, page, "Problems shows WB2001 on line 3", `()=>!!document.querySelector(`+wbnbJS(wbnbWin+` [data-wb="problem"][data-code="WB2001"][data-line="3"]`)+`)`)

	// 4. The fix empties Problems.
	wbnbSetText(t, page, "the fixed program is typed", "' Smoke\nPrint \"Hello, smoke\"\nPrint 6 * 7\n")
	wbnbWait(t, page, "Problems is empty", `()=>!!document.querySelector(`+wbnbJS(wbnbWin+` [data-wb="problems"][data-count="0"]`)+`)`)

	// 5. Run: the program ends with done, and the runner's output reaches the console panel.
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
	wbnbWait(t, page, "the program finishes", `()=>{const r=document.querySelector(`+wbnbJS(wbnbRoot)+`);return r?.dataset.lastExit==='done'&&Number(r.dataset.exitSeq)>=1;}`)
	if out := page.MustEval(`(sel)=>document.querySelector(sel)?.textContent||''`, wbnbWin+` [data-wb="console-out"]`).String(); !strings.Contains(out, "Hello, smoke") || !strings.Contains(out, "42") {
		t.Fatalf("console output = %q, want Hello, smoke and 42\nstate: %s", out, wbnbDump(page))
	}

	// 6. An endless loop runs.
	wbnbSetText(t, page, "the endless loop is typed", wbnbLoop)
	before := wbnbState(t, page).Seq
	wbnbClick(t, page, "the run button is ready for the loop", wbnbWin+` [data-wb="run"]`)
	wbnbWait(t, page, "the loop is running", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.runState==='running'`)

	// 7. The desktop answers a click during the loop: another window becomes active, then a real mouse click on the
	// WasBas title bar makes WasBas the active window again while the loop keeps running.
	page.MustEval(`()=>auditTest.openApp('calculator')`)
	wbnbWait(t, page, "the calculator becomes the active window", `()=>auditTest.state.windows.get(auditTest.state.activeWindowId)?.appId==='calculator'`)
	raw := page.MustEval(`()=>{const calc=[...auditTest.state.windows.values()].find(w=>w.appId==='calculator');calc.element.style.top='460px';const win=[...auditTest.state.windows.values()].find(w=>w.appId==='wasbas');const r=win.element.querySelector('.vd-window-title').getBoundingClientRect();const x=Math.round(r.left+Math.min(r.width/2,40)),y=Math.round(r.top+r.height/2);const hit=document.elementFromPoint(x,y);return JSON.stringify({x,y,inside:!!hit&&win.element.contains(hit),id:String(win.id)});}`).String()
	var target struct {
		X      float64 `json:"x"`
		Y      float64 `json:"y"`
		Inside bool    `json:"inside"`
		ID     string  `json:"id"`
	}
	if err := json.Unmarshal([]byte(raw), &target); err != nil || !target.Inside {
		t.Fatalf("no free point on the WasBas title bar: %s (%v)\nstate: %s", raw, err, wbnbDump(page))
	}
	page.Mouse.MustMoveTo(target.X, target.Y).MustClick(proto.InputMouseButtonLeft)
	wbnbWait(t, page, "the title bar click activates WasBas during the loop", `()=>String(auditTest.state.activeWindowId)===`+wbnbJS(target.ID))
	if st := wbnbState(t, page); st.Run == "idle" || st.Seq != before {
		t.Fatalf("the loop ended before Stop: %+v (exit count before the run: %d)\nstate: %s", st, before, wbnbDump(page))
	}

	// 8. Stop: the runner reports stopped within 1 s, through its own wb:exit (not the 500 ms frame replacement).
	raw = page.MustEval(`async(sel)=>{const root=document.querySelector(sel);const before=Number(root.dataset.exitSeq);const t0=performance.now();root.querySelector('[data-wb="stop"]').click();while(performance.now()-t0<5000){if(Number(root.dataset.exitSeq)>before)return JSON.stringify({ms:Math.round(performance.now()-t0),exit:root.dataset.lastExit,replaced:root.dataset.runReplaced});await new Promise(r=>setTimeout(r,10));}return JSON.stringify({ms:-1,exit:root.dataset.lastExit,replaced:root.dataset.runReplaced});}`, wbnbRoot).String()
	var stop struct {
		Ms       int    `json:"ms"`
		Exit     string `json:"exit"`
		Replaced string `json:"replaced"`
	}
	if err := json.Unmarshal([]byte(raw), &stop); err != nil {
		t.Fatalf("stop timing %q: %v", raw, err)
	}
	if stop.Ms < 0 || stop.Ms > 1000 || stop.Exit != "stopped" || stop.Replaced != "false" {
		t.Fatalf("Stop = %+v, want stopped within 1000 ms without replacing the runner frame\nstate: %s", stop, wbnbDump(page))
	}

	// 9. Save: the tab turns clean and the workspace holds the loop program and the template manifest.
	wbnbClick(t, page, "the save button is ready", wbnbWin+` [data-wb="save"]`)
	wbnbWait(t, page, "the saved tab is clean", `()=>!!document.querySelector(`+wbnbJS(wbnbWin+` [data-wb="tab"][data-path="src/main.bas"][data-dirty="false"]`)+`)`)
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", "Smoke")
	if got, err := os.ReadFile(filepath.Join(dir, "src", "main.bas")); err != nil || string(got) != wbnbLoop {
		t.Fatalf("src/main.bas on disk = %q (%v), want %q", got, err, wbnbLoop)
	}
	if got, err := os.ReadFile(filepath.Join(dir, "wasbas.json")); err != nil || string(got) != wbnbManifest {
		t.Fatalf("wasbas.json on disk = %q (%v), want %q", got, err, wbnbManifest)
	}

	// 10. No script error and no failed request to the WasBas API or the workspace file route during the whole run.
	if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
		t.Fatalf("script errors in the page: %s\nstate: %s", got, wbnbDump(page))
	}
	if got := page.MustEval(`()=>JSON.stringify(window.failedWasBas)`).String(); got != "[]" {
		t.Fatalf("failed requests to /api/wasbas/ or /api/desktop/file: %s\nstate: %s", got, wbnbDump(page))
	}
}
```

- [ ] **Step 2: Check formatting and that the gated test compiles and skips**

```bash
gofmt -l internal/server/wasbas_app_browser_test.go
go test ./internal/server -run TestWasBasAppBrowser -count=1 -v
```
Expected:
- `gofmt -l` prints nothing.
- `--- SKIP: TestWasBasAppBrowser` with `set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas browser smoke test`, then `ok  	aurago/internal/server`.

- [ ] **Step 3: Run the browser smoke test**

```bash
AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasAppBrowser -count=1 -v -timeout 15m
```
Expected:
- `--- PASS: TestWasBasAppBrowser`, then `ok  	aurago/internal/server`.
- A `SKIP` naming a missing or unstartable Chrome means exit criterion 1 is unverified. Report that; do not count it as a pass.
- On a failure, the message names the step and dumps the app state (root data attributes, visible text, script errors, failed requests).
  - Fix the cause only in Part D files.
  - A cause in another part's file (runner, editor, server, demos) is reported, not patched.
- The test closes only the Chrome it started itself (`l.Cleanup`).

- [ ] **Step 4: Run the WasBas server tests**

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```
Expected: `ok  	aurago/internal/server`. `TestWasBasAppBrowser` skips here without the gate.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): browser smoke test for exit criterion 1" -- internal/server/wasbas_app_browser_test.go
```
Expected:
- `detect-changes` lists only the new test file's symbols, with `partial` and `truncated` false. If either is true, re-run it.
- The helper reports one commit containing exactly `internal/server/wasbas_app_browser_test.go`.
