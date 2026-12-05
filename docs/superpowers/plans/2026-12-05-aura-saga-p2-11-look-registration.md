### Task 11: Look and registration: the stylesheet, the icon, the app in the desktop

Until now the app exists only for the Node suites. This task gives it its look and makes the desktop know it.

The stylesheet is the only one of the app. Every selector sits under `.sg-app`, every colour of the frame comes from the desktop material tokens `--vd-mat-*` (with a fallback), and the story page is paper in every theme. `flow.js` sets `data-sg-layout` on the root from the width of the window: `wide` from 1100 px (`WIDE_MIN`), `narrow` below. In the narrow layout the HUD becomes a strip, the keys move under the log, and the panels become a drawer.

Registration is seven small edits in shared files, each of which only adds a row or a branch for the id `aura-saga`: the Go app list, the asset table of the module loader (one stylesheet and the 51 scripts in the order of `assets/aura-saga/modules.json`), the icon glyph, the name of the entry global, the render branch, the window sizes, and the list of apps the session restore skips. The 16 desktop locale files get the app name and one line for a failed load. The guards are written first. Contract: sections 4, 11, 12.2 and 18.

**Files:**
- Test: `ui/desktop_aura_saga_registration_test.go`
- Create: `ui/css/desktop-app-aura-saga.css`
- Create: `ui/img/desktop-icons/aura-saga.svg`
- Modify: `internal/desktop/types.go` (`BuiltinApps()`: one row)
- Modify: `ui/js/desktop/core/module-loader.js`
- Modify: `ui/js/desktop/core/desktop-foundation.js`
- Modify: `ui/js/desktop/core/menus-and-routing.js`
- Modify: `ui/js/desktop/core/window-shell-runtime.js`
- Modify: `ui/js/desktop/core/session-runtime.js`
- Modify: `ui/lang/desktop/<locale>.json` (16 files, two keys each)
- Generated: `ui/js/desktop/bundles/main.bundle.js`

- [ ] **Step 1: Write the failing guards**

Three tests: the stylesheet is scoped to `.sg-app`, reads the material tokens and loads nothing from outside; every literal key of `T.t`, `T.p` and `T.line` exists in the English table; and the registration rows exist and agree with `assets/aura-saga/modules.json`.

File: `ui/desktop_aura_saga_registration_test.go`

```go
package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"aurago/internal/desktop"
)

// Registration guards of AuraSaga: the stylesheet scope, the literal text keys of the modules and the places where the
// desktop shell learns about the app (BuiltinApps row, module loader entry, icon, window preset, locale names).

const (
	auraSagaRegStylesheet = "css/desktop-app-aura-saga.css"
	auraSagaRegIcon       = "img/desktop-icons/aura-saga.svg"
	auraSagaRegIconLimit  = 8192
)

var (
	auraSagaRegCommentRE = regexp.MustCompile(`(?s)/\*.*?\*/`)
	auraSagaRegURLRE     = regexp.MustCompile(`url\(\s*['"]?([^'")]*)`)
	auraSagaRegKeyRE     = regexp.MustCompile(`['"](saga\.ui\.[A-Za-z0-9_.]*)['"]`)
	// T.t('shelf.begin') reads saga.ui.shelf.begin from the chrome table (i18n.js adds the prefix).
	auraSagaRegShortKeyRE = regexp.MustCompile(`\b[A-Za-z]*T\.t\(\s*'([a-z0-9_.]+)'`)
)

func auraSagaRegRead(t *testing.T, rel string) string {
	t.Helper()
	raw, err := os.ReadFile(rel)
	if err != nil {
		t.Fatalf("read %s: %v", rel, err)
	}
	return string(raw)
}

// auraSagaRegSplitTop splits a selector list at commas outside brackets and parentheses.
func auraSagaRegSplitTop(list string) []string {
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

// auraSagaRegWalkCSS visits every style rule of css and reports the selectors that do not start with .sg-app. Grouping
// at-rules (media, supports, container, starting-style, layer) are entered; a declaration block is skipped.
func auraSagaRegWalkCSS(t *testing.T, css string, nested bool) {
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
				auraSagaRegWalkCSS(t, body, nested)
			case "keyframes", "-webkit-keyframes", "font-face":
				t.Errorf("%s: @%s is not used by this sheet", auraSagaRegStylesheet, word)
			default:
				t.Errorf("%s: unsupported at-rule %q", auraSagaRegStylesheet, prelude)
			}
			continue
		}
		for _, sel := range auraSagaRegSplitTop(prelude) {
			if !strings.HasPrefix(sel, ".sg-app") {
				t.Errorf("%s: selector %q does not start with .sg-app", auraSagaRegStylesheet, sel)
			}
		}
	}
}

func TestAuraSagaStylesheetScoped(t *testing.T) {
	css := auraSagaRegCommentRE.ReplaceAllString(auraSagaRegRead(t, auraSagaRegStylesheet), "")
	if strings.Contains(css, "@import") {
		t.Error("@import is not allowed")
	}
	for _, m := range auraSagaRegURLRE.FindAllStringSubmatch(css, -1) {
		target := strings.TrimSpace(m[1])
		if strings.Contains(target, "://") || strings.HasPrefix(target, "//") {
			t.Errorf("remote url(%s)", target)
		}
	}
	if !strings.Contains(css, "--vd-mat-") {
		t.Error("the sheet must read the desktop material tokens (--vd-mat-*)")
	}
	if strings.Count(css, "{") != strings.Count(css, "}") {
		t.Fatal("unbalanced braces")
	}
	auraSagaRegWalkCSS(t, css, false)
}

func TestAuraSagaLiteralTextKeysExist(t *testing.T) {
	var en map[string]string
	if err := json.Unmarshal([]byte(auraSagaRegRead(t, "lang/aura-saga/en.json")), &en); err != nil {
		t.Fatalf("parse lang/aura-saga/en.json: %v", err)
	}
	manifest := loadAuraSagaManifest(t)
	checked := 0
	for _, m := range manifest.Modules {
		src := auraSagaRegRead(t, filepath.Join(auraSagaModuleDir, m.File))
		for _, hit := range auraSagaRegShortKeyRE.FindAllStringSubmatch(src, -1) {
			key := "saga.ui." + hit[1]
			if !strings.HasPrefix(hit[1], "saga.") && !strings.HasSuffix(hit[1], ".") && !strings.HasSuffix(hit[1], "_") { // a trailing . or _ is a prefix completed at run time
				checked++
				if _, ok := en[key]; !ok {
					t.Errorf("%s uses T.t(%q), which lang/aura-saga/en.json lacks as %q", m.File, hit[1], key)
				}
			}
		}
		for _, hit := range auraSagaRegKeyRE.FindAllStringSubmatch(src, -1) {
			key := hit[1]
			if strings.HasSuffix(key, ".") {
				continue // a prefix that the code completes at run time
			}
			checked++
			if _, ok := en[key]; !ok {
				t.Errorf("%s uses the key %q, which lang/aura-saga/en.json lacks", m.File, key)
			}
		}
	}
	if checked == 0 {
		t.Error("no literal saga.ui. key found in the modules: the scan is broken")
	}
}

func TestAuraSagaRegistration(t *testing.T) {
	manifest := loadAuraSagaManifest(t)

	var row *desktop.AppManifest
	for _, app := range desktop.BuiltinApps() {
		if app.ID == "aura-saga" {
			a := app
			row = &a
		}
	}
	if row == nil {
		t.Fatal("desktop.BuiltinApps() has no aura-saga row")
	}
	if row.Name != "AuraSaga" || row.Version != "1.0.0" || row.Icon != "aura-saga" || row.Entry != "builtin://aura-saga" ||
		row.Runtime != desktop.BuiltinRuntime || row.Category != "games" {
		t.Errorf("aura-saga row has wrong fields: %+v", *row)
	}
	if row.Metadata["open_maximized"] != "true" || row.Metadata["logo_path"] != "/"+auraSagaRegIcon {
		t.Errorf("aura-saga row metadata is wrong: %v", row.Metadata)
	}
	if strings.TrimSpace(row.Description) == "" {
		t.Error("aura-saga row has no description")
	}

	icon := auraSagaRegRead(t, auraSagaRegIcon)
	if len(icon) >= auraSagaRegIconLimit {
		t.Errorf("icon is %d bytes, limit %d", len(icon), auraSagaRegIconLimit)
	}
	if !strings.HasPrefix(icon, "<svg") || !strings.Contains(icon, `viewBox="0 0 64 64"`) {
		t.Error("icon must start with <svg and use viewBox 0 0 64 64")
	}
	stripped := strings.Replace(icon, `xmlns="http://www.w3.org/2000/svg"`, "", 1)
	for _, bad := range []string{"<script", "href=", "<image", "<foreignObject", "http"} {
		if strings.Contains(stripped, bad) {
			t.Errorf("icon must not contain %q (only the SVG namespace may mention http)", bad)
		}
	}

	loader := auraSagaRegRead(t, "js/desktop/core/module-loader.js")
	at := strings.Index(loader, "'aura-saga': {")
	if at < 0 {
		t.Fatal("module-loader.js has no 'aura-saga': { block")
	}
	block := loader[at:]
	if end := strings.Index(block, "\n        },"); end > 0 {
		block = block[:end]
	}
	if !strings.Contains(block, "appStyles('/"+auraSagaRegStylesheet+"')") {
		t.Errorf("the aura-saga loader block must load exactly /%s through appStyles", auraSagaRegStylesheet)
	}
	var want []string
	for _, m := range manifest.Modules {
		want = append(want, manifest.Base+m.File)
	}
	var got []string
	for _, m := range regexp.MustCompile(`'(/js/[^']+\.js)'`).FindAllStringSubmatch(block, -1) {
		got = append(got, m[1])
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("module-loader scripts differ from modules.json: loader has %d, manifest %d", len(got), len(want))
		for i := 0; i < len(got) && i < len(want); i++ {
			if got[i] != want[i] {
				t.Errorf("first difference at position %d: loader %q, manifest %q", i+1, got[i], want[i])
				break
			}
		}
	}

	needs := map[string][]string{
		"js/desktop/core/menus-and-routing.js":  {"if (appId === 'aura-saga')", "AuraSagaApp.render", "loadAppScript('aura-saga')"},
		"js/desktop/core/desktop-foundation.js": {"'aura-saga': 'AuraSagaApp'", "'aura-saga': 'AS'"},
		"js/desktop/core/window-shell-runtime.js": {
			"'aura-saga': { width: 1280, height: 800 }", "'aura-saga': { width: 720, height: 520 }",
		},
		"js/desktop/bundles/main.bundle.js": {
			"if (appId === 'aura-saga')", "'aura-saga': 'AuraSagaApp'", "'aura-saga': { width: 1280, height: 800 }",
			"'aura-saga': { width: 720, height: 520 }",
		},
	}
	for file, parts := range needs {
		text := auraSagaRegRead(t, file)
		for _, part := range parts {
			if !strings.Contains(text, part) {
				t.Errorf("%s does not contain %q (run npm run build:ui for the bundle)", file, part)
			}
		}
	}
	session := auraSagaRegRead(t, "js/desktop/core/session-runtime.js")
	if first := strings.SplitN(session, "\n", 2)[0]; !strings.Contains(first, "'aura-drift', 'aura-saga'") {
		t.Error("session-runtime.js line 1 must list 'aura-saga' right after 'aura-drift'")
	}

	for _, code := range auraSagaDataLocales {
		var values map[string]string
		if err := json.Unmarshal([]byte(auraSagaRegRead(t, "lang/desktop/"+code+".json")), &values); err != nil {
			t.Errorf("parse lang/desktop/%s.json: %v", code, err)
			continue
		}
		if values["desktop.app_aura_saga"] != "AuraSaga" {
			t.Errorf("lang/desktop/%s.json: desktop.app_aura_saga = %q, want AuraSaga", code, values["desktop.app_aura_saga"])
		}
		if strings.TrimSpace(values["desktop.aura_saga_load_failed"]) == "" {
			t.Errorf("lang/desktop/%s.json: desktop.aura_saga_load_failed is missing", code)
		}
	}
}
```

- [ ] **Step 2: Run the Go guards and see the new ones fail**

There is no stylesheet yet and the app is not registered.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: FAIL (exit code not 0). The output contains a line like: `--- FAIL: TestAuraSagaStylesheetScoped (0.00s)`

- [ ] **Step 3: Write the stylesheet**

File: `ui/css/desktop-app-aura-saga.css`

```css
/* AuraSaga - illustrated text adventure. Every selector starts with .sg-app.
   Surfaces of the app (rail, shelf ground, buttons) read the desktop material tokens (--vd-mat-*),
   so the seven desktop themes carry through. The story colours (--sg-ink/paper/accent/shade/glow,
   set inline by the flow from the validated look) colour the page, the log ink, the accents and the
   stage frame. Text on a story surface only ever uses ink on paper (the pair of the palette) or a
   mix of ink and paper or of accent and ink, never a free accent on a free ground.
   No @keyframes on purpose: state changes are transitions (full motion only) or static outlines. */

/* ---- root, tokens, type stacks ------------------------------------------------------------ */
.sg-app {
    --sg-ink: #231f1a;
    --sg-paper: #e9e1cf;
    --sg-accent: #8a4b2a;
    --sg-shade: var(--vd-mat-canvas, #2b3138);
    --sg-glow: #f2c879;
    --sg-font: Charter, "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif;
    --sg-ui-font: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    --sg-text-size: 17px;
    --sg-rail: 380px;
    --sg-pad: 12px;
    /* derived; each is a safe pair with its ground */
    --sg-ink-soft: color-mix(in srgb, var(--sg-ink) 70%, var(--sg-paper));
    --sg-ink-ghost: color-mix(in srgb, var(--sg-ink) 50%, transparent);
    --sg-accent-ink: color-mix(in srgb, var(--sg-accent) 58%, var(--sg-ink));
    --sg-hair: color-mix(in srgb, var(--sg-ink) 22%, transparent);
    --sg-frame: color-mix(in srgb, var(--sg-accent) 40%, transparent);
    --sg-tint: color-mix(in srgb, var(--sg-accent) 12%, var(--sg-paper));
    --sg-focus: var(--sg-accent-ink);
    /* rail ground: the desktop card material */
    --sg-rail-bg: var(--vd-mat-card, #2e3238);
    --sg-rail-ink: var(--vd-text, #ece7dc);
    --sg-rail-soft: color-mix(in srgb, var(--sg-rail-ink) 72%, transparent);
    --sg-rail-hair: var(--vd-mat-divider, color-mix(in srgb, var(--sg-rail-ink) 22%, transparent));
    --sg-stage-h: 360px;

    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    container-type: size;
    container-name: sg;
    background: var(--sg-shade);
    color: var(--sg-ink);
    font-family: var(--sg-font);
    font-size: var(--sg-text-size);
    line-height: 1.55;
    -webkit-text-size-adjust: 100%;
    text-size-adjust: 100%;
    -webkit-font-smoothing: antialiased;
}
.sg-app[data-sg-type=humanist] { --sg-font: "Segoe UI", Optima, Candara, "Gill Sans", "Gill Sans MT", Seravek, "Trebuchet MS", sans-serif; }
.sg-app[data-sg-type=grotesk]  { --sg-font: "Helvetica Neue", Helvetica, Arial, "Segoe UI", Roboto, system-ui, sans-serif; }
.sg-app[data-sg-type=mono]     { --sg-font: ui-monospace, "Cascadia Mono", "SF Mono", Consolas, Menlo, "DejaVu Sans Mono", monospace; --sg-text-size: 16px; }
.sg-app[data-sg-type=slab]     { --sg-font: Rockwell, "Rockwell Nova", "Roboto Slab", "Bookman Old Style", Cambria, Georgia, serif; }

.sg-app *, .sg-app *::before, .sg-app *::after { box-sizing: border-box; }
.sg-app [hidden] { display: none !important; }
.sg-app button, .sg-app input { font: inherit; color: inherit; margin: 0; }
.sg-app button { cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.sg-app button:disabled, .sg-app button[aria-disabled=true] { cursor: not-allowed; }
.sg-app canvas { display: block; }
.sg-app ol, .sg-app ul { list-style: none; margin: 0; padding: 0; }
.sg-app h1, .sg-app h2, .sg-app h3, .sg-app p, .sg-app dl, .sg-app dd { margin: 0; }
.sg-app :focus { outline: none; }
.sg-app :focus-visible { outline: 2px solid var(--sg-focus); outline-offset: 2px; }
.sg-app .sg-sr {
    position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden;
    clip: rect(0 0 0 0); clip-path: inset(50%); white-space: nowrap; border: 0;
}
.sg-app .sg-screen { position: absolute; inset: 0; display: flex; flex-direction: column; min-width: 0; min-height: 0; }

/* ---- play layout --------------------------------------------------------------------------- */
.sg-app .sg-play { position: absolute; inset: 0; display: flex; flex-direction: row; background: var(--sg-shade); }
.sg-app .sg-main {
    flex: 1 1 0; min-width: 0; min-height: 0; display: flex; flex-direction: column; align-items: stretch;
    padding: var(--sg-pad) var(--sg-pad) 0;
}
.sg-app[data-sg-layout=wide] .sg-main { --sg-stage-h: min(calc((100cqw - var(--sg-rail) - 2 * var(--sg-pad)) * 9 / 16), 64cqh); }
.sg-app[data-sg-layout=wide] .sg-rail { flex: 0 0 var(--sg-rail); width: var(--sg-rail); }
@container sg (min-width: 1500px) { .sg-app[data-sg-layout=wide] { --sg-rail: 420px; } }
@container sg (min-width: 1800px) { .sg-app { --sg-text-size: 18px; } .sg-app[data-sg-type=mono] { --sg-text-size: 17px; } }
@container sg (min-width: 2600px) { .sg-app { --sg-text-size: 22px; --sg-pad: 20px; } .sg-app[data-sg-layout=wide] { --sg-rail: 520px; } }

/* narrow: one column, HUD strip on top, then main, then the two-row bar, then inventory + tabs */
.sg-app[data-sg-layout=narrow] .sg-play {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto minmax(0, 1fr) auto auto auto auto;
}
.sg-app[data-sg-layout=narrow] .sg-rail { display: contents; }
.sg-app[data-sg-layout=narrow] .sg-main {
    grid-column: 1 / -1; grid-row: 2;
    --sg-pad: 8px;
    padding-top: 4px;
}
/* The stage takes the column's width at 16:9 and gives up height first, down to 80px, so the log keeps four lines. */
.sg-app[data-sg-layout=narrow] .sg-stage-wrap {
    align-self: stretch; width: auto; height: auto; min-height: 80px; margin-bottom: 6px;
    flex: 0 1 calc((100cqw - 2 * var(--sg-pad)) * 9 / 16);
}
.sg-app[data-sg-layout=narrow] .sg-cmd { margin-bottom: 0; }
.sg-app[data-sg-layout=narrow] .sg-hud { grid-column: 1 / -1; grid-row: 1; }
.sg-app[data-sg-layout=narrow] .sg-compass { grid-column: 1 / -1; grid-row: 3; }
.sg-app[data-sg-layout=narrow] .sg-verbs { grid-column: 1 / -1; grid-row: 4; }
.sg-app[data-sg-layout=narrow] .sg-verbs-story { grid-column: 1; grid-row: 5; }
.sg-app[data-sg-layout=narrow] .sg-inv { grid-column: 1 / -1; grid-row: 6; }
.sg-app[data-sg-layout=narrow] .sg-panels { grid-column: 2; grid-row: 5; display: flex; align-items: stretch; }

/* ---- stage: a picture in a frame ------------------------------------------------------------ */
.sg-app .sg-stage-wrap {
    position: relative; flex: 0 0 auto; align-self: center;
    height: var(--sg-stage-h); width: calc(var(--sg-stage-h) * 16 / 9); max-width: 100%;
    margin: 0 0 8px; background: var(--sg-shade);
    border: 1px solid var(--sg-frame);
    box-shadow: 0 6px 22px rgba(0, 0, 0, .45);
}
.sg-app .sg-stage-wrap::after { content: ""; position: absolute; inset: -5px; pointer-events: none; border: 1px solid transparent; }
.sg-app[data-sg-ornament=knot] .sg-stage-wrap::after,
.sg-app[data-sg-ornament=wave] .sg-stage-wrap::after,
.sg-app[data-sg-ornament=leaf] .sg-stage-wrap::after { border-color: color-mix(in srgb, var(--sg-accent) 22%, transparent); }
.sg-app[data-sg-ornament=star] .sg-stage-wrap::after { border-color: color-mix(in srgb, var(--sg-glow) 26%, transparent); border-radius: 2px; }
.sg-app[data-sg-ornament=circuit] .sg-stage-wrap { border-style: dashed; }
.sg-app[data-sg-ornament=circuit] .sg-stage-wrap::after { border-color: color-mix(in srgb, var(--sg-accent) 30%, transparent); inset: -4px; border-width: 0 0 1px 1px; }
.sg-app[data-sg-ornament=frost] .sg-stage-wrap { box-shadow: 0 0 20px color-mix(in srgb, var(--sg-glow) 22%, transparent), 0 6px 22px rgba(0, 0, 0, .45); }
.sg-app .sg-stage { position: absolute; inset: 0; width: 100%; height: 100%; }

.sg-app .sg-hot-label {
    position: absolute; z-index: 3; pointer-events: none; white-space: nowrap;
    transform: translate(-50%, calc(-100% - 12px));
    padding: 2px 10px 3px; background: var(--sg-paper); color: var(--sg-ink);
    border: 1px solid var(--sg-frame); border-radius: 2px;
    font-size: .8em; line-height: 1.3; font-variant-caps: all-small-caps; letter-spacing: .08em;
    box-shadow: 0 2px 8px rgba(0, 0, 0, .4);
}
.sg-app .sg-card {
    position: absolute; z-index: 3; left: 50%; top: 42%; transform: translate(-50%, -50%);
    max-width: 82%; padding: 12px 34px 14px; text-align: center; pointer-events: none;
    background: color-mix(in srgb, var(--sg-paper) 92%, transparent); color: var(--sg-ink);
    border: 1px solid var(--sg-frame); outline: 1px solid var(--sg-hair); outline-offset: -5px;
    display: flex; flex-direction: column; align-items: center; gap: 4px;
    box-shadow: 0 8px 28px rgba(0, 0, 0, .45);
}
.sg-app .sg-card .sg-orn { width: auto; height: 14px; max-width: 100%; }
.sg-app .sg-card-text { font-size: 1.15em; font-variant-caps: all-small-caps; letter-spacing: .14em; }

/* ---- page over the lower third of the stage (choices, interlude options, ending) ----------------- */
.sg-app .sg-page {
    position: absolute; z-index: 4; left: 0; right: 0; bottom: 0; max-height: 72%;
    overflow-y: auto; overscroll-behavior: contain;
    padding: 12px clamp(14px, 4%, 40px) 14px;
    background: var(--sg-paper); color: var(--sg-ink);
    border-top: 1px solid var(--sg-frame);
    box-shadow: 0 -8px 22px rgba(0, 0, 0, .4);
}
.sg-app .sg-page[data-sg-page=ending] { top: 0; max-height: none; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; border-top: 0; box-shadow: none; }
.sg-app .sg-page-title {
    font-size: 1.05em; font-weight: 600; text-align: center; font-variant-caps: all-small-caps; letter-spacing: .16em;
    color: var(--sg-accent-ink); padding-bottom: 6px; margin-bottom: 6px; border-bottom: 1px solid var(--sg-hair);
}
.sg-app .sg-page[data-sg-page=ending] .sg-page-title { font-size: 1.5em; border-bottom: 0; }
.sg-app .sg-page-lines { width: 100%; max-width: 72ch; margin: 0 auto; }
.sg-app .sg-page-lines > li + li { border-top: 1px solid var(--sg-hair); }
.sg-app .sg-page-line {
    display: grid; grid-template-columns: 2.2em minmax(0, 1fr) auto; align-items: baseline; column-gap: 6px;
    width: 100%; min-height: 40px; padding: 6px 8px; text-align: left;
    background: transparent; border: 0; border-left: 3px solid transparent; border-radius: 0; color: var(--sg-ink);
}
.sg-app .sg-page-num { color: var(--sg-accent-ink); font-variant-numeric: lining-nums tabular-nums; text-align: right; padding-right: 6px; }
.sg-app .sg-page-num::after { content: "."; }
.sg-app .sg-page-cost { color: var(--sg-ink-soft); font-size: .86em; font-style: italic; text-align: right; white-space: nowrap; }
.sg-app .sg-page-line:hover:not(:disabled):not([aria-disabled=true]):not([aria-disabled=true]),
.sg-app .sg-page-line:focus-visible { background: var(--sg-tint); border-left-color: var(--sg-accent-ink); }
.sg-app .sg-page-line:active:not(:disabled):not([aria-disabled=true]) { background: color-mix(in srgb, var(--sg-accent) 22%, var(--sg-paper)); }
.sg-app .sg-page-line:disabled, .sg-app .sg-page-line[aria-disabled=true] { color: var(--sg-ink-soft); }
.sg-app .sg-page-line:disabled .sg-page-text, .sg-app .sg-page-line[aria-disabled=true] .sg-page-text { font-style: italic; }
.sg-app .sg-page-cont {
    display: block; margin: 8px auto 0; padding: 6px 22px 7px; min-height: 36px;
    background: transparent; color: var(--sg-ink); border: 0; border-top: 1px solid var(--sg-hair); border-bottom: 1px solid var(--sg-hair);
    font-variant-caps: all-small-caps; letter-spacing: .16em; border-radius: 0;
}
.sg-app .sg-page-cont:hover { background: var(--sg-tint); border-color: var(--sg-accent-ink); }
.sg-app .sg-page-cont:active { background: color-mix(in srgb, var(--sg-accent) 22%, var(--sg-paper)); }
.sg-app .sg-page-tally { display: flex; justify-content: center; gap: 8px; margin-top: 12px; }
.sg-app .sg-tally-dot { width: 9px; height: 9px; transform: rotate(45deg); border: 1px solid var(--sg-ink-soft); background: transparent; }
.sg-app .sg-tally-dot--found { background: var(--sg-accent-ink); border-color: var(--sg-accent-ink); }

/* ---- the log is the page -------------------------------------------------------------------- */
.sg-app .sg-log {
    flex: 1 1 150px; min-height: 150px; display: flex; flex-direction: column; position: relative;
    background: var(--sg-paper); color: var(--sg-ink); border-top: 1px solid var(--sg-frame);
}
.sg-app[data-sg-layout=narrow] .sg-log {
    --sg-log-min: calc(var(--sg-text-size) * 1.55 * 4 + 10px);
    min-height: var(--sg-log-min); flex: 1 0 var(--sg-log-min);
}
.sg-app[data-sg-layout=narrow] .sg-log-scroll { padding-top: 6px; padding-bottom: 4px; }
.sg-app .sg-log-scroll {
    flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain;
    padding: 14px max(18px, calc((100% - 72ch) / 2)) 10px;
    scrollbar-width: thin; scrollbar-color: var(--sg-hair) transparent;
}
.sg-app .sg-log-place {
    display: flex; align-items: center; justify-content: center; gap: 14px;
    margin: 1.1em 0 .8em; font-size: 1.05em; font-weight: 600; text-align: center;
    font-variant-caps: all-small-caps; letter-spacing: .2em; color: var(--sg-ink);
}
.sg-app .sg-log-place:first-child { margin-top: .2em; }
.sg-app .sg-log-place .sg-orn { flex: 0 1 auto; width: auto; height: 14px; min-width: 0; max-width: 30%; opacity: .85; }
.sg-app .sg-line { margin: 0 0 .75em; max-width: 72ch; overflow-wrap: break-word; hyphens: auto; -webkit-hyphens: auto; }
.sg-app .sg-line--desc { color: var(--sg-ink); }
.sg-app .sg-line--speech { padding-left: 1.4em; text-indent: -1.4em; margin-bottom: .55em; }
.sg-app .sg-line--speech .sg-text { text-indent: 0; }
.sg-app .sg-speaker {
    margin-right: .5em; color: var(--sg-accent-ink); font-weight: 600;
    font-variant-caps: all-small-caps; letter-spacing: .1em;
}
.sg-app .sg-line--speech .sg-speaker::after { content: "\2009\2014"; color: var(--sg-ink-soft); font-weight: 400; }
.sg-app .sg-line--beat { padding-left: .9em; border-left: 2px solid var(--sg-hair); }
.sg-app .sg-line--window { padding-left: .9em; border-left: 2px solid var(--sg-accent-ink); font-style: italic; }
.sg-app .sg-line--journal {
    margin-left: .6em; padding: .35em .8em .4em; font-size: .95em; color: var(--sg-ink);
    background: var(--sg-tint); border-left: 2px dotted var(--sg-accent-ink);
}
.sg-app .sg-line--refuse, .sg-app .sg-line--sys { font-style: italic; color: var(--sg-ink-soft); }
.sg-app .sg-line--sys { font-size: .9em; text-align: center; max-width: none; }
.sg-app .sg-line--echo { color: var(--sg-ink-soft); margin-top: 1.1em; margin-bottom: .45em; }
.sg-app .sg-line--echo::before { content: "\203A"; margin-right: .55em; color: var(--sg-accent-ink); font-weight: 700; }
.sg-app .sg-line--mark { font-size: .84em; line-height: 1.4; color: var(--sg-ink-soft); margin: -.25em 0 .5em; padding-left: 1.3em; position: relative; }
.sg-app .sg-line--mark::before {
    content: ""; position: absolute; left: .4em; top: .55em; width: 5px; height: 5px; transform: rotate(45deg); background: var(--sg-accent-ink);
}
.sg-app .sg-line--ending { text-align: center; font-size: 1.15em; font-style: italic; margin: 1.2em auto; }
.sg-app .sg-word--known { color: inherit; }
.sg-app .sg-word--unknown { white-space: nowrap; border-bottom: 1px dotted var(--sg-accent-ink); }
.sg-app .sg-glyph { display: inline-block; height: 1.05em; width: auto; vertical-align: -.16em; }
.sg-app .sg-word-row .sg-glyph { height: 1.4em; }
.sg-app .sg-cands {
    flex: 0 0 auto; display: flex; flex-wrap: wrap; gap: 6px; padding: 4px max(18px, calc((100% - 72ch) / 2)) 8px;
    border-top: 1px solid var(--sg-hair);
}
.sg-app .sg-cands:empty { display: none; }

/* ---- chips: name tags on the page ------------------------------------------------------------ */
.sg-app {
    --sg-chip-ink: var(--sg-ink);
    --sg-chip-bg: transparent;
    --sg-chip-solid: var(--sg-paper);
    --sg-chip-line: color-mix(in srgb, var(--sg-ink) 38%, transparent);
    --sg-chip-lit-bg: var(--sg-tint);
    --sg-chip-lit-line: var(--sg-accent-ink);
    --sg-chip-press: color-mix(in srgb, var(--sg-accent) 24%, var(--sg-paper));
}
.sg-app .sg-chip {
    display: inline-flex; align-items: center; flex: 0 0 auto; height: 28px; max-width: 100%; padding: 0 10px;
    background: var(--sg-chip-bg); color: var(--sg-chip-ink);
    border: 1px solid var(--sg-chip-line); border-radius: 2px;
    font-size: .88em; line-height: 1; white-space: nowrap; letter-spacing: .02em;
}
.sg-app .sg-chip-name { overflow: hidden; text-overflow: ellipsis; }
.sg-app .sg-chip:hover:not(:disabled):not([aria-disabled=true]) { border-color: var(--sg-chip-lit-line); background: var(--sg-chip-lit-bg); }
.sg-app .sg-chip:active:not(:disabled):not([aria-disabled=true]) { background: var(--sg-chip-press); }
.sg-app .sg-chip--lit { border-color: var(--sg-chip-lit-line); background: var(--sg-chip-lit-bg); box-shadow: inset 0 -2px 0 var(--sg-chip-lit-line); }
.sg-app .sg-chip--dim { opacity: .45; }
.sg-app .sg-chip:disabled, .sg-app .sg-chip[aria-disabled=true] { opacity: .55; border-style: dashed; }
.sg-app .sg-chip--cand { height: auto; min-height: 28px; padding: 4px 10px; white-space: normal; text-align: left; font-style: italic; }
.sg-app .sg-chip--leave { margin-left: auto; font-style: italic; border-style: dashed; }
.sg-app .sg-chips {
    flex: 0 0 auto; display: flex; flex-wrap: nowrap; align-items: center; gap: 4px 14px; min-height: 36px;
    padding: 4px max(18px, calc((100% - 72ch) / 2)); overflow-x: auto; overflow-y: hidden;
    background: var(--sg-paper); border-top: 1px solid var(--sg-hair); scrollbar-width: thin; scrollbar-color: var(--sg-hair) transparent;
}
.sg-app .sg-chip-group { display: flex; flex: 0 0 auto; align-items: center; gap: 6px; }
.sg-app .sg-chip-group + .sg-chip-group { padding-left: 14px; border-left: 1px solid var(--sg-hair); }
.sg-app .sg-chip-group:empty { display: none; }
.sg-app .sg-chip-group[data-sg-group=topics] .sg-chip { font-variant-numeric: tabular-nums; }

/* ---- command line: one field without a box ------------------------------------------------------ */
.sg-app .sg-cmd {
    flex: 0 0 auto; display: grid; grid-template-columns: auto minmax(0, auto) minmax(0, 1fr); align-items: center; min-height: 44px;
    padding: 0 max(18px, calc((100% - 72ch) / 2)); margin-bottom: var(--sg-pad);
    background: var(--sg-paper); border-top: 1px solid var(--sg-hair);
    box-shadow: inset 0 -2px 0 transparent;
}
.sg-app .sg-cmd:focus-within { box-shadow: inset 0 -2px 0 var(--sg-accent-ink); }
.sg-app .sg-cmd-prompt { grid-column: 1; grid-row: 1; padding-right: .6em; color: var(--sg-accent-ink); font-weight: 700; }
.sg-app .sg-cmd-input, .sg-app .sg-cmd-ghost {
    grid-column: 2; grid-row: 1; min-width: 0; height: 36px; padding: 0; margin: 0; border: 0;
    font-family: var(--sg-font); font-size: 1em; line-height: 36px;
}
.sg-app .sg-cmd-input {
    position: relative; z-index: 1; width: 100%; background: transparent; color: var(--sg-ink);
    caret-color: var(--sg-accent-ink); border-radius: 0; box-shadow: none;
}
.sg-app .sg-cmd-input:focus, .sg-app .sg-cmd-input:focus-visible { outline: none; }
.sg-app .sg-cmd-input::placeholder { color: var(--sg-ink-soft); font-style: italic; opacity: 1; }
.sg-app .sg-cmd-ghost { overflow: hidden; white-space: pre; pointer-events: none; color: var(--sg-ink-ghost); }

/* ---- rail: the instrument panel on the desktop material --------------------------------------- */
.sg-app {
    --sg-key-bg: var(--vd-mat-btn, color-mix(in srgb, var(--sg-rail-ink) 8%, var(--sg-rail-bg)));
    --sg-key-ink: var(--vd-mat-btn-text, var(--sg-rail-ink));
    --sg-key-line: var(--vd-mat-btn-border, var(--sg-rail-hair));
    --sg-key-hover: var(--vd-mat-btn-hover, var(--vd-mat-hover, color-mix(in srgb, var(--sg-rail-ink) 14%, var(--sg-rail-bg))));
    --sg-key-on-bg: var(--vd-mat-selected, color-mix(in srgb, var(--sg-rail-ink) 22%, var(--sg-rail-bg)));
    --sg-key-on-ink: var(--vd-mat-selected-text, var(--sg-key-ink));
    --sg-key-on-edge: var(--vd-mat-selected-edge, inset 0 2px 5px rgba(0, 0, 0, .35));
}
.sg-app .sg-rail {
    --sg-focus: var(--sg-rail-ink);
    display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow-x: hidden; overflow-y: auto;
    padding: 10px 12px 12px; gap: 10px;
    background: var(--sg-rail-bg); color: var(--sg-rail-ink);
    border-left: 1px solid var(--sg-rail-hair); box-shadow: var(--vd-mat-side-edge, none);
    font-family: var(--sg-ui-font); font-size: 14px; line-height: 1.35;
    scrollbar-width: thin;
}
.sg-app[data-sg-layout=narrow] .sg-hud, .sg-app[data-sg-layout=narrow] .sg-compass, .sg-app[data-sg-layout=narrow] .sg-verbs,
.sg-app[data-sg-layout=narrow] .sg-verbs-story, .sg-app[data-sg-layout=narrow] .sg-inv, .sg-app[data-sg-layout=narrow] .sg-panels {
    --sg-focus: var(--sg-rail-ink);
    background: var(--sg-rail-bg); color: var(--sg-rail-ink); font-family: var(--sg-ui-font); font-size: 13px; line-height: 1.3;
}
.sg-app .sg-rail .sg-chip, .sg-app[data-sg-layout=narrow] .sg-inv .sg-chip {
    --sg-chip-ink: var(--sg-key-ink); --sg-chip-bg: var(--sg-key-bg); --sg-chip-solid: var(--sg-key-bg); --sg-chip-line: var(--sg-key-line);
    --sg-chip-lit-bg: var(--sg-key-hover); --sg-chip-lit-line: var(--sg-rail-ink); --sg-chip-press: var(--sg-key-on-bg);
}

/* HUD */
.sg-app .sg-hud {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "place marks" "phase marks" "meters meters";
    column-gap: 8px; row-gap: 2px; padding-bottom: 8px; border-bottom: 1px solid var(--sg-rail-hair);
}
.sg-app .sg-hud-place {
    grid-area: place; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    font-family: var(--sg-font); font-size: 1.25em; font-weight: 600; letter-spacing: .04em; color: var(--sg-rail-ink);
}
.sg-app .sg-hud-phase { grid-area: phase; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--sg-rail-soft); font-variant-caps: all-small-caps; letter-spacing: .12em; }
.sg-app .sg-hud-marks { grid-area: marks; display: flex; align-items: center; gap: 6px; }
.sg-app .sg-mark { display: inline-block; width: 10px; height: 10px; border: 1px solid var(--sg-rail-ink); border-radius: 50%; }
.sg-app .sg-mark--save { background: var(--sg-rail-ink); }
.sg-app .sg-mark--nosave { background: repeating-linear-gradient(45deg, transparent 0 2px, var(--sg-rail-ink) 2px 3px); }
.sg-app .sg-hud-menu {
    min-width: 32px; height: 28px; padding: 0 8px; background: var(--sg-key-bg); color: var(--sg-key-ink);
    border: 1px solid var(--sg-key-line); border-radius: 2px; font-variant-caps: all-small-caps; letter-spacing: .1em;
}
.sg-app .sg-hud-menu { grid-area: menu; }
.sg-app .sg-hud-menu:hover { background: var(--sg-key-hover); }
.sg-app .sg-hud-menu:active { background: var(--sg-key-on-bg); box-shadow: var(--sg-key-on-edge); }
.sg-app .sg-meters { grid-area: meters; display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: 6px; }
.sg-app .sg-meters:empty { display: none; }
.sg-app .sg-meter { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
.sg-app .sg-meter-name { color: var(--sg-rail-soft); font-variant-caps: all-small-caps; letter-spacing: .1em; }
.sg-app .sg-meter-value { font-variant-numeric: tabular-nums; font-weight: 700; color: var(--sg-rail-ink); }
.sg-app .sg-meter--pips { align-items: center; }
.sg-app .sg-pip { display: inline-block; width: 9px; height: 9px; margin-right: 3px; border: 1px solid var(--sg-rail-ink); transform: rotate(45deg); background: transparent; }
.sg-app .sg-pip--on { background: var(--sg-rail-ink); }
.sg-app .sg-meter--gauge { align-items: center; flex: 1 1 120px; }
.sg-app .sg-gauge { position: relative; flex: 1 1 auto; height: 6px; min-width: 60px; border: 1px solid var(--sg-rail-ink); overflow: hidden; }
.sg-app .sg-gauge-fill { display: block; height: 100%; background: color-mix(in srgb, var(--sg-accent) 55%, var(--sg-rail-ink)); }

/* compass: a 3 by 3 rose, the look key in the middle, extras on a fourth row */
.sg-app .sg-compass { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); grid-auto-rows: minmax(46px, auto); gap: 4px; }
.sg-app .sg-compass > * { grid-column: span 4; }
.sg-app .sg-exit, .sg-app .sg-compass-look {
    display: grid; grid-template-columns: minmax(0, 1fr); align-content: center; justify-items: center; gap: 0; min-width: 0; min-height: 46px; padding: 3px 4px;
    background: var(--sg-key-bg); color: var(--sg-key-ink); border: 1px solid var(--sg-key-line); border-radius: 2px;
    text-align: center; line-height: 1.15; overflow: hidden;
}
.sg-app .sg-exit-dir { font-size: .72em; font-variant-caps: all-small-caps; letter-spacing: .14em; color: var(--sg-rail-soft); text-transform: lowercase; }
.sg-app .sg-exit-to { max-width: 100%; font-family: var(--sg-font); font-size: 1em; font-weight: 600; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
.sg-app .sg-exit-cost { font-size: .72em; color: var(--sg-rail-soft); font-variant-numeric: tabular-nums; }
.sg-app .sg-exit:hover:not(:disabled):not([aria-disabled=true]), .sg-app .sg-compass-look:hover { background: var(--sg-key-hover); }
.sg-app .sg-exit:active:not(:disabled):not([aria-disabled=true]), .sg-app .sg-compass-look:active { background: var(--sg-key-on-bg); color: var(--sg-key-on-ink); box-shadow: var(--sg-key-on-edge); }
.sg-app .sg-exit:disabled, .sg-app .sg-exit[aria-disabled=true] { background: transparent; border-style: dashed; color: var(--sg-rail-soft); opacity: .7; }
.sg-app .sg-compass-look { grid-column: 5 / span 4; grid-row: 2; border-radius: 50%; min-height: 46px; font-variant-caps: all-small-caps; letter-spacing: .08em; align-content: center; }
.sg-app .sg-exit[data-sg-dir=nw] { grid-column: 1 / span 4; grid-row: 1; }
.sg-app .sg-exit[data-sg-dir=n]  { grid-column: 5 / span 4; grid-row: 1; }
.sg-app .sg-exit[data-sg-dir=ne] { grid-column: 9 / span 4; grid-row: 1; }
.sg-app .sg-exit[data-sg-dir=w]  { grid-column: 1 / span 4; grid-row: 2; }
.sg-app .sg-exit[data-sg-dir=e]  { grid-column: 9 / span 4; grid-row: 2; }
.sg-app .sg-exit[data-sg-dir=sw] { grid-column: 1 / span 4; grid-row: 3; }
.sg-app .sg-exit[data-sg-dir=s]  { grid-column: 5 / span 4; grid-row: 3; }
.sg-app .sg-exit[data-sg-dir=se] { grid-column: 9 / span 4; grid-row: 3; }
.sg-app .sg-exit[data-sg-dir=up]   { grid-column: 1 / span 3; grid-row: 4; }
.sg-app .sg-exit[data-sg-dir=down] { grid-column: 4 / span 3; grid-row: 4; }
.sg-app .sg-exit[data-sg-dir=in]   { grid-column: 7 / span 3; grid-row: 4; }
.sg-app .sg-exit[data-sg-dir=out]  { grid-column: 10 / span 3; grid-row: 4; }
.sg-app .sg-exit-extra { grid-column: 1 / -1; grid-row: 5; display: flex; flex-wrap: wrap; gap: 4px; }
.sg-app .sg-exit-extra:empty { display: none; }
.sg-app .sg-exit--custom { flex: 1 1 30%; grid-column: auto; min-height: 36px; }

/* verbs: a row of equal engraved keys; a pending verb stays pressed */
.sg-app .sg-verbs, .sg-app .sg-verbs-story { display: flex; flex-wrap: nowrap; gap: 4px; }
.sg-app .sg-verbs-story { flex-wrap: wrap; }
.sg-app .sg-verbs-story:empty { display: none; }
.sg-app .sg-verb {
    flex: 1 1 0; min-width: 0; min-height: 34px; padding: 4px 4px 5px;
    display: inline-flex; flex-direction: column; align-items: center; justify-content: center;
    background: var(--sg-key-bg); color: var(--sg-key-ink);
    border: 1px solid var(--sg-key-line); border-bottom-width: 3px; border-radius: 2px;
    font-size: .86em; font-variant-caps: all-small-caps; letter-spacing: .12em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.sg-app .sg-verb--story { flex: 1 1 30%; }
.sg-app .sg-verb-cost { font-size: .8em; letter-spacing: 0; font-variant-numeric: tabular-nums; color: var(--sg-rail-soft); }
.sg-app .sg-verb:hover:not(:disabled):not([aria-disabled=true]) { background: var(--sg-key-hover); }
.sg-app .sg-verb:active:not(:disabled):not([aria-disabled=true]), .sg-app .sg-verb--pending {
    background: var(--sg-key-on-bg); color: var(--sg-key-on-ink); box-shadow: var(--sg-key-on-edge);
    border-bottom-width: 1px; padding-top: 6px; padding-bottom: 7px;
}
.sg-app .sg-verb--pending .sg-verb-cost { color: inherit; }
.sg-app .sg-verb--dim { opacity: .45; }
.sg-app .sg-verb:disabled, .sg-app .sg-verb[aria-disabled=true] { opacity: .5; border-style: dashed; border-bottom-width: 1px; }

/* inventory */
.sg-app .sg-inv { display: flex; flex-wrap: wrap; gap: 4px; align-content: flex-start; min-height: 0; }
.sg-app .sg-inv:empty { display: none; }
.sg-app[data-sg-layout=narrow] .sg-inv { flex-wrap: nowrap; overflow-x: auto; padding: 4px 8px; align-items: center; scrollbar-width: thin; }

/* panels: tabs of a ledger, the page below */
.sg-app .sg-panels { flex: 1 1 140px; min-height: 120px; display: flex; flex-direction: column; min-width: 0; }
.sg-app .sg-tabs { display: flex; flex-wrap: wrap; gap: 2px; border-bottom: 1px solid var(--sg-rail-hair); }
.sg-app .sg-tab {
    min-height: 28px; padding: 3px 10px 4px; background: transparent; color: var(--sg-rail-soft);
    border: 1px solid transparent; border-bottom: 0; border-radius: 3px 3px 0 0; margin-bottom: -1px;
    font-size: .88em; font-variant-caps: all-small-caps; letter-spacing: .1em; white-space: nowrap;
}
.sg-app .sg-tab:hover { color: var(--sg-rail-ink); background: var(--vd-mat-hover, transparent); }
.sg-app .sg-tab[aria-selected=true], .sg-app .sg-tab[aria-pressed=true], .sg-app .sg-tab[aria-expanded=true] {
    color: var(--sg-key-on-ink); background: var(--sg-key-on-bg); border-color: var(--sg-rail-hair); box-shadow: var(--vd-mat-selected-edge, none);
}
.sg-app .sg-panel { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 8px 2px; scrollbar-width: thin; overscroll-behavior: contain; }
.sg-app .sg-panel:empty::after { content: "\2014"; color: var(--sg-rail-soft); }
.sg-app .sg-slot-cell {
    display: inline-flex; align-items: center; justify-content: center; min-width: 44px; min-height: 44px; margin: 0 4px 4px 0; padding: 4px 8px;
    border: 1px dashed var(--sg-rail-soft); border-radius: 2px; color: var(--sg-rail-soft); font-size: .9em;
}
.sg-app .sg-slot-cell--full { border-style: solid; border-color: var(--sg-rail-ink); color: var(--sg-rail-ink); background: var(--sg-key-bg); }
.sg-app .sg-word-row { display: flex; align-items: center; gap: 10px; padding: 3px 0; border-bottom: 1px solid var(--sg-rail-hair); }
.sg-app .sg-gloss { color: var(--sg-rail-ink); font-style: italic; font-family: var(--sg-font); }
.sg-app .sg-jline { padding: 6px 0 6px 10px; margin-bottom: 4px; border-left: 2px dotted var(--sg-rail-soft); font-family: var(--sg-font); font-size: 1.02em; line-height: 1.45; }
.sg-app .sg-rec { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 12px; }
.sg-app .sg-rec dt { color: var(--sg-rail-soft); font-variant-caps: all-small-caps; letter-spacing: .1em; }
.sg-app .sg-rec dd { font-family: var(--sg-font); overflow-wrap: anywhere; }

/* narrow bar: compass as one row, verbs row, drawer for the panels */
.sg-app[data-sg-layout=narrow] .sg-compass {
    display: flex; flex-wrap: nowrap; gap: 4px; padding: 4px 8px; overflow-x: auto; scrollbar-width: thin; border-top: 1px solid var(--sg-rail-hair);
}
.sg-app[data-sg-layout=narrow] .sg-compass > * { flex: 0 0 auto; min-width: 76px; max-width: 150px; min-height: 40px; }
.sg-app[data-sg-layout=narrow] .sg-compass-look { order: -1; border-radius: 2px; }
.sg-app[data-sg-layout=narrow] .sg-exit-extra { display: contents; }
.sg-app[data-sg-layout=narrow] .sg-verbs { padding: 0 8px 4px; }
.sg-app[data-sg-layout=narrow] .sg-verbs-story { padding: 0 8px 4px; }
.sg-app[data-sg-layout=narrow] .sg-hud {
    grid-template-columns: auto auto minmax(0, 1fr) auto auto; grid-template-areas: "place phase meters marks menu"; align-items: center; column-gap: 12px;
    padding: 4px 8px; min-height: 36px; border-bottom: 1px solid var(--sg-rail-hair);
}
.sg-app[data-sg-layout=narrow] .sg-hud-place { font-size: 1.1em; }
.sg-app[data-sg-layout=narrow] .sg-meters { margin-top: 0; flex-wrap: nowrap; overflow: hidden; }
.sg-app[data-sg-layout=narrow] .sg-panels { min-height: 0; flex: 0 0 auto; padding: 0 8px; border-top: 1px solid var(--sg-rail-hair); }
.sg-app[data-sg-layout=narrow] .sg-tabs { flex-wrap: nowrap; border-bottom: 0; align-items: center; position: relative; z-index: 7; background: var(--sg-rail-bg); }
.sg-app[data-sg-layout=narrow] .sg-panel {
    position: absolute; z-index: 6; top: 36px; right: 0; bottom: 0; width: min(340px, 88%);
    padding: 10px 12px; background: var(--sg-rail-bg); color: var(--sg-rail-ink); border-left: 1px solid var(--sg-rail-hair);
    box-shadow: -8px 0 22px rgba(0, 0, 0, .4); font-family: var(--sg-ui-font); font-size: 13px;
    display: none;
}
/* closed until the player presses a tab (the wide layout always shows the open panel) */
.sg-app[data-sg-layout=narrow] .sg-panels[data-sg-drawer=open] .sg-panel:not([hidden]) { display: block; }

/* ---- pulse and flash: a class the flow sets for a moment; the outline is static ------------------ */
.sg-app .sg-chip, .sg-app .sg-exit, .sg-app .sg-compass-look, .sg-app .sg-verb, .sg-app .sg-tab { outline: 2px solid transparent; outline-offset: 2px; }
.sg-app .sg-pulse { outline-color: var(--sg-focus); }
.sg-app .sg-rail .sg-pulse { outline-color: var(--sg-rail-ink); }
.sg-app .sg-chip:focus-visible, .sg-app .sg-exit:focus-visible, .sg-app .sg-compass-look:focus-visible,
.sg-app .sg-verb:focus-visible, .sg-app .sg-tab:focus-visible { outline-color: var(--sg-focus); }
.sg-app .sg-flash { background: color-mix(in srgb, var(--sg-accent) 24%, transparent); }

/* ---- shelf: books on a plank -------------------------------------------------------------- */
.sg-app .sg-shelf {
    padding: clamp(16px, 4cqh, 48px) clamp(16px, 5cqw, 80px); gap: 18px; overflow-y: auto;
    background: var(--vd-mat-canvas, var(--sg-shade)); color: var(--vd-text, #ece7dc); font-family: var(--sg-ui-font);
    --sg-focus: var(--vd-text, #ece7dc);
}
.sg-app .sg-shelf-head { text-align: center; }
.sg-app .sg-shelf-head h1 {
    font-family: var(--vd-mat-heading-font, var(--sg-font)); font-weight: var(--vd-mat-heading-weight, 600);
    color: var(--vd-mat-heading-color, inherit); letter-spacing: .18em; font-size: clamp(22px, 3.4cqw, 40px); line-height: 1.15;
    font-variant-caps: all-small-caps; text-transform: var(--vd-mat-heading-transform, none);
}
.sg-app .sg-shelf-sub { margin-top: 6px; font-family: var(--sg-font); font-style: italic; opacity: .78; }
.sg-app .sg-shelf-row {
    display: flex; flex-wrap: wrap; justify-content: center; align-items: flex-end; gap: 28px clamp(16px, 3cqw, 40px);
    padding: 0 8px 18px; border-bottom: 10px solid var(--vd-mat-bar-color, color-mix(in srgb, var(--vd-text, #ece7dc) 24%, transparent));
}
.sg-app .sg-cover {
    position: relative; display: flex; flex-direction: column; width: clamp(240px, 26cqw, 340px); min-width: 0;
    background: var(--vd-mat-card, #2e3238); color: var(--vd-text, #ece7dc);
    border: 1px solid var(--vd-mat-card-border, var(--vd-mat-divider, rgba(255, 255, 255, .16)));
    border-radius: 2px 5px 5px 2px; box-shadow: var(--vd-mat-card-shadow, 0 8px 18px rgba(0, 0, 0, .4));
    overflow: hidden; isolation: isolate;
}
.sg-app .sg-cover::before {
    content: ""; position: absolute; z-index: 2; left: 0; top: 0; bottom: 0; width: 9px; pointer-events: none;
    background: linear-gradient(90deg, rgba(0, 0, 0, .38), rgba(0, 0, 0, 0) 85%); border-right: 1px solid rgba(255, 255, 255, .12);
}
.sg-app .sg-cover:hover { box-shadow: var(--vd-mat-card-shadow, 0 8px 18px rgba(0, 0, 0, .4)), 0 0 0 1px var(--vd-text, currentColor); }
.sg-app .sg-cover-art { width: 100%; height: auto; aspect-ratio: 16 / 9; object-fit: cover; background: var(--sg-shade); }
.sg-app .sg-cover-ribbon {
    position: absolute; z-index: 3; top: 12px; right: -1px; padding: 2px 12px 3px 14px;
    background: var(--vd-mat-primary, #7a3b22); color: var(--vd-mat-primary-text, #fff3e6);
    font-size: .74em; font-variant-caps: all-small-caps; letter-spacing: .14em; line-height: 1.3;
    clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%, 7px 50%);
}
.sg-app .sg-cover-title { padding: 10px 14px 0 18px; font-family: var(--sg-font); font-size: 1.2em; font-weight: 600; line-height: 1.2; color: var(--vd-mat-heading-color, inherit); }
.sg-app .sg-cover-tag { padding: 3px 14px 0 18px; font-family: var(--sg-font); font-style: italic; font-size: .92em; opacity: .9; }
.sg-app .sg-cover-meta { padding: 6px 14px 0 18px; font-size: .78em; font-variant-caps: all-small-caps; letter-spacing: .12em; opacity: .8; }
.sg-app .sg-cover-actions { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 12px 12px 18px; margin-top: auto; }
.sg-app .sg-shelf-note { text-align: center; font-family: var(--sg-font); font-style: italic; opacity: .85; }
.sg-app .sg-shelf > .sg-btn--quiet { align-self: center; }

/* buttons of the screens around the game */
.sg-app .sg-btn {
    min-height: 34px; padding: 4px 14px 5px; background: var(--vd-mat-btn, rgba(255, 255, 255, .08)); color: var(--vd-mat-btn-text, var(--vd-text, #ece7dc));
    border: 1px solid var(--vd-mat-btn-border, rgba(255, 255, 255, .2)); border-radius: 2px; box-shadow: none;
    font-family: var(--sg-ui-font); font-size: .86em; font-variant-caps: all-small-caps; letter-spacing: .12em;
}
.sg-app .sg-btn:hover:not(:disabled):not([aria-disabled=true]) { background: var(--vd-mat-btn-hover, var(--vd-mat-hover, rgba(255, 255, 255, .16))); }
.sg-app .sg-btn:active:not(:disabled):not([aria-disabled=true]) { box-shadow: inset 0 2px 5px rgba(0, 0, 0, .35); }
.sg-app .sg-btn:disabled { opacity: .5; border-style: dashed; }
.sg-app .sg-btn--primary { background: var(--vd-mat-primary, #7a3b22); color: var(--vd-mat-primary-text, #fff3e6); border-color: var(--vd-mat-primary-border, transparent); }
.sg-app .sg-btn--primary:hover:not(:disabled):not([aria-disabled=true]) { background: var(--vd-mat-primary-hover, var(--vd-mat-primary, #8a4528)); filter: brightness(1.08); }
.sg-app .sg-btn--quiet { background: transparent; border-color: transparent; color: inherit; text-decoration: underline; text-underline-offset: 3px; text-decoration-color: color-mix(in srgb, currentColor 40%, transparent); }
.sg-app .sg-btn--quiet:hover:not(:disabled):not([aria-disabled=true]) { background: transparent; text-decoration-color: currentColor; }
.sg-app .sg-page .sg-btn, .sg-app .sg-menu-card .sg-btn { background: transparent; color: var(--sg-ink); border-color: var(--sg-hair); border-top-color: var(--sg-ink-soft); }
.sg-app .sg-page .sg-btn--primary, .sg-app .sg-menu-card .sg-btn--primary { background: var(--sg-ink); color: var(--sg-paper); border-color: var(--sg-ink); }
.sg-app .sg-page .sg-btn:hover:not(:disabled):not([aria-disabled=true]), .sg-app .sg-menu-card .sg-btn:hover:not(:disabled):not([aria-disabled=true]) { background: var(--sg-tint); }
.sg-app .sg-page .sg-btn--primary:hover:not(:disabled):not([aria-disabled=true]), .sg-app .sg-menu-card .sg-btn--primary:hover:not(:disabled):not([aria-disabled=true]) { background: var(--sg-ink-soft); color: var(--sg-paper); }

/* loading and error: one ornament, one line */
.sg-app .sg-loading, .sg-app .sg-error {
    align-items: center; justify-content: center; gap: 18px; padding: 24px; text-align: center;
    background: var(--vd-mat-canvas, var(--sg-shade)); color: var(--vd-text, #ece7dc); font-family: var(--sg-font);
    --sg-focus: var(--vd-text, #ece7dc);
}
.sg-app .sg-loading .sg-orn, .sg-app .sg-error .sg-orn { width: auto; height: 28px; max-width: 70%; opacity: .85; }
.sg-app .sg-msg { max-width: 46ch; font-size: 1.12em; font-style: italic; }
.sg-app .sg-error .sg-msg { font-style: normal; }

/* ---- menu, save pages, settings: pages of the same book ----------------------------------------- */
.sg-app .sg-menu {
    position: absolute; z-index: 20; inset: 0; display: flex; align-items: center; justify-content: center; padding: clamp(10px, 4cqh, 48px);
    background: color-mix(in srgb, var(--sg-shade) 78%, transparent);
}
.sg-app .sg-menu-card {
    width: min(560px, 100%); max-height: 100%; overflow-y: auto; overscroll-behavior: contain; padding: clamp(14px, 3cqh, 30px) clamp(16px, 4cqw, 40px) clamp(14px, 3cqh, 26px);
    background: var(--sg-paper); color: var(--sg-ink); border: 1px solid var(--sg-frame); outline: 1px solid var(--sg-hair); outline-offset: -6px;
    box-shadow: 0 14px 44px rgba(0, 0, 0, .55); --sg-focus: var(--sg-accent-ink);
    scrollbar-width: thin; scrollbar-color: var(--sg-hair) transparent;
}
.sg-app .sg-menu-title {
    margin-bottom: 14px; padding-bottom: 8px; text-align: center; border-bottom: 1px solid var(--sg-hair);
    font-size: 1.3em; font-weight: 600; font-variant-caps: all-small-caps; letter-spacing: .2em;
}
.sg-app .sg-menu-list > li + li { border-top: 1px solid var(--sg-hair); }
.sg-app .sg-menu-item {
    display: block; width: 100%; min-height: 42px; padding: 7px 12px; text-align: left; background: transparent; border: 0; border-left: 3px solid transparent; border-radius: 0;
    color: var(--sg-ink); font-size: 1.04em; font-variant-caps: all-small-caps; letter-spacing: .12em;
}
.sg-app .sg-menu-item:hover:not(:disabled):not([aria-disabled=true]), .sg-app .sg-menu-item:focus-visible { background: var(--sg-tint); border-left-color: var(--sg-accent-ink); }
.sg-app .sg-menu-item:active:not(:disabled):not([aria-disabled=true]) { background: color-mix(in srgb, var(--sg-accent) 22%, var(--sg-paper)); }
.sg-app .sg-menu-item:disabled { color: var(--sg-ink-soft); }
.sg-app .sg-menu-item--armed, .sg-app .sg-menu-item--armed:hover { background: var(--sg-ink); color: var(--sg-paper); border-left-color: var(--sg-accent); font-style: italic; }
.sg-app .sg-slots { display: flex; flex-direction: column; margin-top: 6px; }
.sg-app .sg-slot {
    display: grid; grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: "name title when"; align-items: baseline; column-gap: 12px;
    width: 100%; min-height: 48px; padding: 8px 10px; text-align: left; background: transparent; border: 0; border-bottom: 1px dotted var(--sg-ink-soft); border-left: 3px solid transparent; border-radius: 0; color: var(--sg-ink);
}
.sg-app .sg-slot-name { grid-area: name; color: var(--sg-accent-ink); font-variant-caps: all-small-caps; letter-spacing: .14em; font-weight: 600; }
.sg-app .sg-slot-title { grid-area: title; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sg-app .sg-slot-when { grid-area: when; color: var(--sg-ink-soft); font-size: .86em; font-style: italic; font-variant-numeric: tabular-nums; white-space: nowrap; }
.sg-app .sg-slot:hover:not(:disabled):not([aria-disabled=true]), .sg-app .sg-slot:focus-visible { background: var(--sg-tint); border-left-color: var(--sg-accent-ink); }
.sg-app .sg-slot:active:not(:disabled):not([aria-disabled=true]) { background: color-mix(in srgb, var(--sg-accent) 22%, var(--sg-paper)); }
.sg-app .sg-slot:disabled { color: var(--sg-ink-soft); cursor: default; }
.sg-app .sg-set { display: flex; flex-direction: column; margin-top: 6px; }
.sg-app .sg-set-row { display: grid; grid-template-columns: minmax(0, 1fr) auto auto auto; align-items: center; gap: 6px; min-height: 46px; padding: 4px 6px; border-bottom: 1px dotted var(--sg-ink-soft); }
.sg-app .sg-set-label { font-variant-caps: all-small-caps; letter-spacing: .1em; }
.sg-app .sg-set-value { min-width: 5.5em; text-align: center; font-variant-numeric: tabular-nums; font-style: italic; }
.sg-app .sg-set-dec, .sg-app .sg-set-inc {
    width: 34px; height: 34px; padding: 0; background: transparent; color: var(--sg-ink); border: 1px solid var(--sg-ink-soft); border-radius: 2px; line-height: 1;
}
.sg-app .sg-set-dec:hover:not(:disabled):not([aria-disabled=true]), .sg-app .sg-set-inc:hover:not(:disabled):not([aria-disabled=true]) { background: var(--sg-tint); border-color: var(--sg-accent-ink); }
.sg-app .sg-set-dec:active:not(:disabled):not([aria-disabled=true]), .sg-app .sg-set-inc:active:not(:disabled):not([aria-disabled=true]) { background: color-mix(in srgb, var(--sg-accent) 22%, var(--sg-paper)); }
.sg-app .sg-set-dec:disabled, .sg-app .sg-set-inc:disabled { opacity: .4; border-style: dashed; }


/* ---- aligned with the real DOM of the widget modules ----------------------------------------------- */
.sg-app .sg-line--line { color: var(--sg-ink); }
.sg-app .sg-cmd { outline: 2px solid transparent; outline-offset: -2px; }
.sg-app .sg-cmd.sg-pulse { outline-color: var(--sg-focus); }
.sg-app .sg-cmd[data-sg-locked] .sg-cmd-prompt { color: var(--sg-ink-soft); }
.sg-app .sg-cmd[data-sg-locked] .sg-cmd-input { color: var(--sg-ink-soft); }
/* the input is as wide as its text, so the ghost (only the rest of the sentence) follows the caret */
.sg-app .sg-cmd-input { field-sizing: content; min-width: 2ch; max-width: 100%; width: auto; }
.sg-app .sg-cmd-ghost { grid-column: 3; padding-left: 0; }
/* an empty field is as wide as its placeholder: the ghost of a pending verb starts where the typed text starts */
.sg-app .sg-cmd:has(.sg-cmd-input:placeholder-shown) .sg-cmd-ghost { grid-column: 2; }
.sg-app .sg-cmd:has(.sg-cmd-ghost:not(:empty)) .sg-cmd-input::placeholder { color: transparent; }
@supports not (field-sizing: content) {
    .sg-app .sg-cmd-input { width: 100%; }
    .sg-app .sg-cmd-ghost { grid-column: 2; }
}

.sg-app .sg-chip { gap: 7px; }
.sg-app .sg-chip-num { color: var(--sg-accent-ink); font-variant-numeric: lining-nums tabular-nums; font-weight: 600; }
.sg-app .sg-chip-num::after { content: "."; }
.sg-app .sg-chip-cost { color: var(--sg-ink-soft); font-size: .86em; font-style: italic; }
.sg-app .sg-rail .sg-chip-num, .sg-app .sg-rail .sg-chip-cost { color: var(--sg-rail-soft); }
.sg-app .sg-chip[aria-pressed=true] { background: var(--sg-chip-ink); color: var(--sg-chip-solid); border-color: var(--sg-chip-ink); }
.sg-app .sg-chip[aria-disabled=true], .sg-app .sg-exit[aria-disabled=true], .sg-app .sg-compass-look[aria-disabled=true],
.sg-app .sg-slot-cell[aria-disabled=true] { cursor: not-allowed; }
.sg-app .sg-chip[aria-disabled=true] { opacity: .55; border-style: dashed; }
.sg-app .sg-compass-look[aria-disabled=true] { opacity: .6; border-style: dashed; }
.sg-app .sg-verb[aria-disabled=true] { opacity: .5; border-style: dashed; border-bottom-width: 1px; cursor: not-allowed; }
.sg-app .sg-verb--dim { opacity: .45; }
.sg-app .sg-verb[aria-pressed=true] {
    background: var(--sg-key-on-bg); color: var(--sg-key-on-ink); box-shadow: var(--sg-key-on-edge);
    border-bottom-width: 1px; padding-top: 6px; padding-bottom: 7px;
}
.sg-app .sg-chips-why {
    flex: 0 1 auto; min-width: 0; margin-left: auto; padding-left: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    color: var(--sg-ink-soft); font-size: .84em; font-style: italic;
}
.sg-app .sg-chips-why:empty { display: none; }

.sg-app .sg-page-line[aria-disabled=true] { color: var(--sg-ink-soft); cursor: not-allowed; }
.sg-app .sg-page-line[aria-disabled=true] .sg-page-text { font-style: italic; }
.sg-app .sg-page > .sg-page-text { max-width: 60ch; margin: 0 auto 8px; text-align: center; }
.sg-app .sg-page[data-sg-page=ending] .sg-page-lines { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 14px; margin-top: 10px; }
.sg-app .sg-page[data-sg-page=ending] .sg-page-lines > li { border-top: 0; flex: 0 1 auto; }
.sg-app .sg-page[data-sg-page=ending] .sg-page-line {
    display: inline-grid; grid-template-columns: auto auto; width: auto; padding: 6px 18px 7px; text-align: center;
    border: 1px solid var(--sg-hair); border-top-color: var(--sg-ink-soft); border-left-width: 1px;
    font-variant-caps: all-small-caps; letter-spacing: .14em;
}
.sg-app .sg-page[data-sg-page=ending] .sg-page-line:hover:not([aria-disabled=true]),
.sg-app .sg-page[data-sg-page=ending] .sg-page-line:focus-visible { border-color: var(--sg-accent-ink); }
.sg-app .sg-page[data-sg-page=ending] .sg-page-cost:empty { display: none; }

.sg-app .sg-slot-cell { background: transparent; font: inherit; text-align: center; }
.sg-app .sg-slot-cell .sg-gloss { display: block; font-size: .8em; }
.sg-app button.sg-slot-cell--full:hover { background: var(--sg-key-hover); }
.sg-app .sg-slot-cell--put { border-style: solid; border-color: var(--sg-rail-soft); color: var(--sg-rail-ink); }
.sg-app .sg-slot-cell--put:hover:not([aria-disabled=true]) { background: var(--sg-key-hover); border-color: var(--sg-rail-ink); }
.sg-app .sg-slot-cell--put:active:not([aria-disabled=true]) { background: var(--sg-key-on-bg); box-shadow: var(--sg-key-on-edge); }
.sg-app .sg-slot-cell--put[aria-disabled=true] { border-style: dashed; opacity: .6; }

/* a meter that just changed: a mark above (up) or below (down) instead of colour; a payment is a double line */
.sg-app .sg-meter.sg-flash[data-sg-change=up] { box-shadow: 0 -2px 0 var(--sg-rail-ink); }
.sg-app .sg-meter.sg-flash[data-sg-change=down] { box-shadow: 0 2px 0 var(--sg-rail-ink); }
.sg-app .sg-meter.sg-flash[data-sg-pay] { box-shadow: 0 2px 0 var(--sg-rail-ink), 0 4px 0 var(--sg-rail-soft); }
.sg-app .sg-meter.sg-flash { background: color-mix(in srgb, var(--sg-rail-ink) 14%, transparent); }
.sg-app .sg-tab.sg-flash { background: color-mix(in srgb, var(--sg-rail-ink) 18%, transparent); }


/* ---- shelf, menu, loading and error aligned with the built screens ---------------------------------- */
.sg-app .sg-shelf > * { flex: 0 0 auto; }
.sg-app .sg-shelf-row { margin-block: auto; }
.sg-app .sg-shelf-notes { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.sg-app .sg-shelf-notes:empty { display: none; }
.sg-app .sg-shelf-note[data-sg-note=damaged] { font-style: normal; border-bottom: 1px dotted currentColor; }
.sg-app .sg-cover:focus-visible, .sg-app .sg-cover:focus-within { box-shadow: var(--vd-mat-card-shadow, 0 8px 18px rgba(0, 0, 0, .4)), 0 0 0 2px var(--vd-text, currentColor); }
.sg-app .sg-cover-actions .sg-btn { flex: 1 1 0; min-width: 0; height: 44px; padding: 3px 8px 4px; line-height: 1.15; text-align: center; }
.sg-app .sg-cover-actions .sg-btn[data-sg-act=resume] { flex-grow: 1.4; }
/* waiting for the confirming press: inverted, same box, so nothing moves */
.sg-app .sg-btn--armed, .sg-app .sg-btn--armed:hover:not(:disabled):not([aria-disabled=true]) {
    background: var(--vd-text, #ece7dc); color: var(--vd-mat-canvas, #2b3138); border-color: var(--vd-text, #ece7dc); font-style: italic;
}
.sg-app .sg-msg:empty { display: none; }

.sg-app .sg-menu-msg { min-height: 1.7em; margin: -6px 0 10px; text-align: center; font-size: .9em; font-style: italic; color: var(--sg-ink-soft); }
.sg-app .sg-menu-hint { margin-top: 14px; text-align: center; font-size: .84em; font-style: italic; color: var(--sg-ink-soft); }
.sg-app .sg-menu-line { margin: 0 0 .7em; max-width: 60ch; }
.sg-app .sg-menu-card > .sg-menu-item { margin-top: 12px; border-top: 1px solid var(--sg-hair); text-align: center; }
.sg-app .sg-menu-item[aria-disabled=true], .sg-app .sg-slot[aria-disabled=true] { color: var(--sg-ink-soft); cursor: not-allowed; }
.sg-app .sg-slot[aria-disabled=true]:hover { background: transparent; border-left-color: transparent; }
.sg-app .sg-set-dec[aria-disabled=true], .sg-app .sg-set-inc[aria-disabled=true] { opacity: .4; border-style: dashed; cursor: not-allowed; }
.sg-app .sg-set-dec:hover:not([aria-disabled=true]), .sg-app .sg-set-inc:hover:not([aria-disabled=true]) { background: var(--sg-tint); border-color: var(--sg-accent-ink); }

/* ---- motion: full only, never under reduced; the desktop switch is read by the flow into data-sg-motion --- */
@media (prefers-reduced-motion: no-preference) {
    .sg-app[data-sg-motion=full] .sg-page { transition: transform 220ms ease-out, opacity 220ms ease-out; }
    .sg-app[data-sg-motion=full] .sg-page[data-sg-page=ending] { transition: opacity 220ms ease-out; }
    @starting-style {
        .sg-app[data-sg-motion=full] .sg-page { transform: translateY(26px); opacity: 0; }
        .sg-app[data-sg-motion=full] .sg-page[data-sg-page=ending] { transform: none; }
        .sg-app[data-sg-motion=full] .sg-menu { opacity: 0; }
        .sg-app[data-sg-motion=full] .sg-card { opacity: 0; }
    }
    .sg-app[data-sg-motion=full] .sg-menu { transition: opacity 160ms ease-out; }
    .sg-app[data-sg-motion=full] .sg-card { transition: opacity 300ms ease-out; }
    .sg-app[data-sg-motion=full] .sg-chip,
    .sg-app[data-sg-motion=full] .sg-exit,
    .sg-app[data-sg-motion=full] .sg-compass-look,
    .sg-app[data-sg-motion=full] .sg-verb,
    .sg-app[data-sg-motion=full] .sg-cmd,
    .sg-app[data-sg-motion=full] .sg-tab { transition: outline-color 600ms ease-out, background-color 120ms linear, border-color 120ms linear, opacity 160ms linear; }
    .sg-app[data-sg-motion=full] .sg-pulse { transition-duration: 120ms, 120ms, 120ms, 160ms; }
    .sg-app[data-sg-motion=full] .sg-meter-value,
    .sg-app[data-sg-motion=full] .sg-pip,
    .sg-app[data-sg-motion=full] .sg-flash { transition: background-color 400ms ease-out, color 400ms ease-out; }
    .sg-app[data-sg-motion=full] .sg-gauge-fill { transition: width 400ms ease-out; }
    .sg-app[data-sg-motion=full] .sg-page-line,
    .sg-app[data-sg-motion=full] .sg-menu-item,
    .sg-app[data-sg-motion=full] .sg-slot,
    .sg-app[data-sg-motion=full] .sg-btn { transition: background-color 120ms linear, border-color 120ms linear; }
}
/* Reduced: no movement at all; changes are an instant change or a static outline. */
.sg-app[data-sg-motion=reduced] *, .sg-app[data-sg-motion=reduced] *::before, .sg-app[data-sg-motion=reduced] *::after {
    transition: none !important; animation: none !important; scroll-behavior: auto !important;
}
.sg-app[data-sg-motion=reduced] .sg-flash { outline: 2px solid var(--sg-focus); outline-offset: -2px; }
.sg-app[data-sg-motion=reduced] .sg-pulse { outline-style: dashed; }
@media (prefers-reduced-motion: reduce) {
    .sg-app *, .sg-app *::before, .sg-app *::after { transition: none !important; animation: none !important; scroll-behavior: auto !important; }
}

/* ---- forced colours: keep boundaries visible ------------------------------------------------- */
@media (forced-colors: active) {
    .sg-app .sg-chip, .sg-app .sg-exit, .sg-app .sg-verb, .sg-app .sg-btn, .sg-app .sg-tab, .sg-app .sg-page-line { border: 1px solid ButtonText; }
    .sg-app .sg-verb--pending { background: Highlight; color: HighlightText; }
}
```

- [ ] **Step 4: Add the app icon**

File: `ui/img/desktop-icons/aura-saga.svg`

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <path fill="#2f4a5c" d="M4 14c10-4 21-3 28 3 7-6 18-7 28-3v38c-10-4-21-3-28 3-7-6-18-7-28-3z"/>
  <path fill="#f1e4c3" d="M7 16c9-3 18-2 25 3v32c-7-4-16-5-25-3z"/>
  <path fill="#e6d4a8" d="M57 16c-9-3-18-2-25 3v32c7-4 16-5 25-3z"/>
  <path fill="none" stroke="#9a8157" stroke-linecap="round" stroke-width="2" d="M12 25q7-2 14 1M12 31q7-2 14 1M12 37q7-2 14 1"/>
  <path fill="#c0432f" d="M44 22l4 10-4 10-4-10z"/>
  <path fill="#f4c767" d="M44 27l1.6 3.4L49 32l-3.4 1.6L44 37l-1.6-3.4L39 32l3.4-1.6z"/>
  <circle cx="44" cy="32" r="1.8" fill="#2f4a5c"/>
</svg>
```

- [ ] **Step 5: Check the blast radius of the shared functions before you edit them**

The root `CLAUDE.md` asks for a GitNexus impact check before an existing function is edited. These are the results measured for this plan (`direction: "upstream"`; the index was 74 commits behind `HEAD`, so every count is a lower bound):

| Symbol | File | Risk | Affected |
|---|---|---|---|
| `BuiltinApps` | `internal/desktop/types.go` | LOW | 22 symbols, 4 direct callers |
| `renderAppContent` | `ui/js/desktop/core/menus-and-routing.js` | LOW | 8 symbols |
| `iconGlyph` | `ui/js/desktop/core/desktop-foundation.js` | MEDIUM | 28 symbols, 8 direct callers |
| `appGlobalName` | `ui/js/desktop/core/desktop-foundation.js` | LOW | 3 symbols |
| `appWindowSize` | `ui/js/desktop/core/window-shell-runtime.js` | LOW | 9 symbols |
| `appWindowMinSize` | `ui/js/desktop/core/window-shell-runtime.js` | LOW | 28 symbols |
| `DESKTOP_APP_ASSETS` | `ui/js/desktop/core/module-loader.js` | UNKNOWN: not in the index | text search: read inside `module-loader.js`, and parsed as text by Go tests of package `ui` (the registration tests of each app, `desktop_app_materials_test.go`, `frontend_optimization_test.go`) |
| `SESSION_SKIP_APP_IDS` | `ui/js/desktop/core/session-runtime.js` | UNKNOWN: no callers resolved | text search: used only inside `session-runtime.js` (and its copy in the bundle) |

No result is HIGH or CRITICAL. Every edit of the next three steps adds a row or a branch for the id `aura-saga` and changes no existing row, which is why a MEDIUM result on `iconGlyph` is acceptable. Run the checks again before you edit (`impact` with `target` set to the symbol and `direction: "upstream"`). If one now reports HIGH or CRITICAL, stop and report it before you change anything. An UNKNOWN result is not an all-clear: repeat the text search for the two table names.


- [ ] **Step 6: Add the app to the Go app list**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/internal/desktop/types.go b/internal/desktop/types.go
index c81280809..fb502c028 100644
--- a/internal/desktop/types.go
+++ b/internal/desktop/types.go
@@ -854,6 +854,7 @@ func BuiltinApps() []AppManifest {
 		{ID: "aura-drift", Name: "Aura Drift", Version: "1.0.0", Icon: "aura-drift", Entry: "builtin://aura-drift", Runtime: BuiltinRuntime, Category: "games", Description: "3D arcade racing with a 2D fallback, deterministic vehicle physics, eight venues, tricks, twenty weapons and synthesized sound.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/aura-drift.svg"}},
 		{ID: "runenpfad", Name: "Runenpfad", Version: "1.0.0", Icon: "runenpfad", Entry: "builtin://runenpfad", Runtime: BuiltinRuntime, Category: "games", Description: "2D action platformer campaign across five worlds and twenty-five levels using the Game Maker sprite and sound packs.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/runenpfad/icon.svg"}},
 		{ID: "startrader", Name: "StarTrader", Version: "1.0.0", Icon: "startrader", Entry: "builtin://startrader", Runtime: BuiltinRuntime, Category: "games", Description: "Space trading and combat across 64 seeded galaxies: living markets, factions at war, missions, 3D flight with a 2D tactical view and a Strudel soundtrack.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/startrader.svg"}},
+		{ID: "aura-saga", Name: "AuraSaga", Version: "1.0.0", Icon: "aura-saga", Entry: "builtin://aura-saga", Runtime: BuiltinRuntime, Category: "games", Description: "Illustrated text adventures: type or click, five stories with branches and several endings, playable without AI.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/aura-saga.svg"}},
 		{ID: "minigolf", Name: "AuraGolf", Version: "1.0.0", Icon: "gamepad", Entry: "builtin://minigolf", Runtime: BuiltinRuntime, Category: "games", Description: "Play eighteen relaxing 3D minigolf holes solo or with friends on the same device.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/minigolf.svg"}},
 		{ID: "pinball", Name: "AuraPinball", Version: "1.0.0", Icon: "pinball", Entry: "builtin://pinball", Runtime: BuiltinRuntime, Category: "games", Description: "Four original 3D pinball tables with physical flippers, multiball, training and local multiplayer.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/pinball.svg"}},
 		{ID: "chess", Name: "Chess", Version: "1.0.0", Icon: "chess", Entry: "builtin://chess", Runtime: BuiltinRuntime, Category: "games", Description: "Play chess against Stockfish or the AuraGo agent.", Permissions: []string{"notifications"}},
```

- [ ] **Step 7: Register assets, glyph, entry global, render branch, window sizes and the session skip list**

Most of these files use CRLF line endings; `git apply` keeps them. The script list in `module-loader.js` must stay in the order of `assets/aura-saga/modules.json`; the guard compares the two. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/core/module-loader.js b/ui/js/desktop/core/module-loader.js
index 1c83b04e4..25f2fb200 100644
--- a/ui/js/desktop/core/module-loader.js
+++ b/ui/js/desktop/core/module-loader.js
@@ -245,6 +245,62 @@
                 '/js/desktop/apps/startrader/app.js'
             ]
         },
+        'aura-saga': {
+            styles: appStyles('/css/desktop-app-aura-saga.css'),
+            scripts: [
+                '/js/desktop/apps/aura-saga/core.js',
+                '/js/desktop/apps/aura-saga/rng.js',
+                '/js/desktop/apps/aura-saga/pack-schema.js',
+                '/js/desktop/apps/aura-saga/pack.js',
+                '/js/desktop/apps/aura-saga/rules.js',
+                '/js/desktop/apps/aura-saga/text.js',
+                '/js/desktop/apps/aura-saga/world.js',
+                '/js/desktop/apps/aura-saga/state.js',
+                '/js/desktop/apps/aura-saga/dialogue.js',
+                '/js/desktop/apps/aura-saga/commands.js',
+                '/js/desktop/apps/aura-saga/engine.js',
+                '/js/desktop/apps/aura-saga/triggers.js',
+                '/js/desktop/apps/aura-saga/lexicon.js',
+                '/js/desktop/apps/aura-saga/parser.js',
+                '/js/desktop/apps/aura-saga/director.js',
+                '/js/desktop/apps/aura-saga/ai-validate.js',
+                '/js/desktop/apps/aura-saga/save-core.js',
+                '/js/desktop/apps/aura-saga/words.js',
+                '/js/desktop/apps/aura-saga/sentence.js',
+                '/js/desktop/apps/aura-saga/offers.js',
+                '/js/desktop/apps/aura-saga/scene.js',
+                '/js/desktop/apps/aura-saga/pacing.js',
+                '/js/desktop/apps/aura-saga/interlude.js',
+                '/js/desktop/apps/aura-saga/log-core.js',
+                '/js/desktop/apps/aura-saga/prefs.js',
+                '/js/desktop/apps/aura-saga/kit.js',
+                '/js/desktop/apps/aura-saga/net.js',
+                '/js/desktop/apps/aura-saga/i18n.js',
+                '/js/desktop/apps/aura-saga/save.js',
+                '/js/desktop/apps/aura-saga/art.js',
+                '/js/desktop/apps/aura-saga/stage-paint.js',
+                '/js/desktop/apps/aura-saga/stage-grade.js',
+                '/js/desktop/apps/aura-saga/stage-fx.js',
+                '/js/desktop/apps/aura-saga/stage-sprites.js',
+                '/js/desktop/apps/aura-saga/stage.js',
+                '/js/desktop/apps/aura-saga/audio-synth.js',
+                '/js/desktop/apps/aura-saga/audio-music.js',
+                '/js/desktop/apps/aura-saga/audio-ambience.js',
+                '/js/desktop/apps/aura-saga/audio.js',
+                '/js/desktop/apps/aura-saga/ui-log.js',
+                '/js/desktop/apps/aura-saga/ui-input.js',
+                '/js/desktop/apps/aura-saga/ui-actions.js',
+                '/js/desktop/apps/aura-saga/ui-hud.js',
+                '/js/desktop/apps/aura-saga/ui-panels.js',
+                '/js/desktop/apps/aura-saga/ui-page.js',
+                '/js/desktop/apps/aura-saga/ui-shelf.js',
+                '/js/desktop/apps/aura-saga/ui-menu.js',
+                '/js/desktop/apps/aura-saga/flow-queue.js',
+                '/js/desktop/apps/aura-saga/flow-play.js',
+                '/js/desktop/apps/aura-saga/flow.js',
+                '/js/desktop/apps/aura-saga/app.js'
+            ]
+        },
         infra: { styles: appStyles('/css/desktop-app-infra.css', '/css/desktop-app-infra-canvas.css'), scripts: ['/js/desktop/apps/infra-model.js', '/js/desktop/apps/infra-lanes.js', '/js/desktop/apps/infra-store.js', '/js/desktop/apps/infra-picker.js', '/js/desktop/apps/infra-canvas.js', '/js/desktop/apps/infra-gestures.js', '/js/desktop/apps/infra-arrange.js', '/js/desktop/apps/infra-library.js', '/js/desktop/apps/infra-cleanup.js', '/js/desktop/apps/infra-inspector-forms.js', '/js/desktop/apps/infra-inspector.js', '/js/desktop/apps/infra-table.js', '/js/desktop/apps/infra-dialogs.js', '/js/desktop/apps/infra-import.js', '/js/desktop/apps/infra-menus.js', '/js/desktop/apps/infra.js'] },
         'ruview': { styles: appStyles('/css/ruview.css'), scripts: ['/js/desktop/apps/ruview-model.js', '/js/desktop/apps/ruview-store.js', '/js/desktop/apps/ruview-views.js', '/js/desktop/apps/ruview.js'] },
         'docker-manager': { styles: appStyles('/css/xterm.css', '/css/desktop-app-docker-manager.css'), scripts: ['/js/vendor/xterm.min.js', '/js/vendor/xterm-addon-fit.min.js', '/js/desktop/apps/docker-manager-model.js', '/js/desktop/apps/docker-manager-stack-model.js', '/js/desktop/apps/docker-manager-groups.js', '/js/desktop/apps/docker-manager-charts.js', '/js/desktop/apps/docker-manager-store.js', '/js/desktop/apps/docker-manager-live.js', '/js/desktop/apps/docker-manager-views.js', '/js/desktop/apps/docker-manager-stacks.js', '/js/desktop/apps/docker-manager-editor.js', '/js/desktop/apps/docker-manager-ops.js', '/js/desktop/apps/docker-manager-logs.js', '/js/desktop/apps/docker-manager-terminal.js', '/js/desktop/apps/docker-manager-panes.js', '/js/desktop/apps/docker-manager-palette.js', '/js/desktop/apps/docker-manager-dialogs.js', '/js/desktop/apps/docker-manager-newstack.js', '/js/desktop/apps/docker-manager.js'] },
```

```diff
diff --git a/ui/js/desktop/core/desktop-foundation.js b/ui/js/desktop/core/desktop-foundation.js
index 8996162b6..f14e51c0c 100644
--- a/ui/js/desktop/core/desktop-foundation.js
+++ b/ui/js/desktop/core/desktop-foundation.js
@@ -423,6 +423,7 @@
             'galaxa-deluxe': 'Gx',
             'aura-drift': 'AD',
             startrader: 'ST',
+            'aura-saga': 'AS',
             runenpfad: 'Rp',
             nasscad: 'NC',
             people: 'Pp',
@@ -660,6 +661,7 @@
             'aura-drift': 'AuraDriftApp',
             runenpfad: 'RunenpfadApp',
             startrader: 'StarTraderApp',
+            'aura-saga': 'AuraSagaApp',
             'minigolf': 'MinigolfApp',
             'pinball': 'PinballApp',
             layerling: 'LayerlingApp',
```

```diff
diff --git a/ui/js/desktop/core/menus-and-routing.js b/ui/js/desktop/core/menus-and-routing.js
index bc6727617..68be46fc8 100644
--- a/ui/js/desktop/core/menus-and-routing.js
+++ b/ui/js/desktop/core/menus-and-routing.js
@@ -1967,6 +1967,19 @@ if (appId === 'pixel') {
                 focusWindow: winId => { if (state.windows.has(winId)) focusWindow(winId); }
             }));
         }
+        if (appId === 'aura-saga') {
+            if (!window.AuraSagaApp) {
+                window.AuraDesktopModules.loadAppScript('aura-saga').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
+                return;
+            }
+            return window.AuraSagaApp.render(contentEl(id), id, Object.assign({}, context || {}, {
+                esc, t, api, readonly: desktopReadonly(), notify: showDesktopNotification,
+                lang: String(window.SYSTEM_LANG || document.documentElement.lang || 'en').slice(0, 2).toLowerCase(),
+                isActive: () => state.activeWindowId === id,
+                setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
+                focusWindow: winId => { if (state.windows.has(winId)) focusWindow(winId); }
+            }));
+        }
         if (appId === 'runenpfad') {
             if (!window.RunenpfadApp) {
                 window.AuraDesktopModules.loadAppScript('runenpfad').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
```

```diff
diff --git a/ui/js/desktop/core/window-shell-runtime.js b/ui/js/desktop/core/window-shell-runtime.js
index f85297e73..e91f3bb8c 100644
--- a/ui/js/desktop/core/window-shell-runtime.js
+++ b/ui/js/desktop/core/window-shell-runtime.js
@@ -1379,6 +1379,7 @@
             'aura-drift': { width: 1120, height: 720 },
             runenpfad: { width: 1180, height: 740 },
             startrader: { width: 1280, height: 800 },
+            'aura-saga': { width: 1280, height: 800 },
             chess: { width: 980, height: 680 },
             layerling: { width: 1280, height: 850 },
             nasscad: { width: 1280, height: 850 },
@@ -1412,7 +1413,7 @@
         if (appId === 'teevee') return { width: 1140, height: 540 }; // Keep the sidebar above its 1050px content breakpoint plus wood trim.
         if (appId === 'meshcore') return { width: 360, height: 480 };
         if (appId === 'bookshelf') return { width: 620, height: 460 };
-        const mins = { 'system-info': { width: 560, height: 460 }, 'log-viewer': { width: 640, height: 420 }, 'virtual-computers': { width: 640, height: 480 }, 'network-cameras': { width: 680, height: 480 }, 'sip-phone': { width: 340, height: 580 }, 'live-speech': { width: 340, height: 460 }, calculator: { width: 280, height: 420 }, gallery: { width: 640, height: 480 }, pixel: { width: 700, height: 500 }, chess: { width: 720, height: 520 }, 'retro-games': { width: 640, height: 480 }, noisemaker: { width: 760, height: 520 }, easydrag: { width: 360, height: 480 } };
+        const mins = { 'system-info': { width: 560, height: 460 }, 'log-viewer': { width: 640, height: 420 }, 'virtual-computers': { width: 640, height: 480 }, 'network-cameras': { width: 680, height: 480 }, 'sip-phone': { width: 340, height: 580 }, 'live-speech': { width: 340, height: 460 }, calculator: { width: 280, height: 420 }, gallery: { width: 640, height: 480 }, pixel: { width: 700, height: 500 }, chess: { width: 720, height: 520 }, 'retro-games': { width: 640, height: 480 }, noisemaker: { width: 760, height: 520 }, easydrag: { width: 360, height: 480 }, 'aura-saga': { width: 720, height: 520 } };
         return mins[appId] || { width: WINDOW_MIN_W, height: WINDOW_MIN_H };
     }
 
```

```diff
diff --git a/ui/js/desktop/core/session-runtime.js b/ui/js/desktop/core/session-runtime.js
index 543d0b635..0e3cbd4d1 100644
--- a/ui/js/desktop/core/session-runtime.js
+++ b/ui/js/desktop/core/session-runtime.js
@@ -1,4 +1,4 @@
-    const SESSION_SKIP_APP_IDS = new Set(['sip-phone', 'live-speech', 'quick-connect', 'galaxa-deluxe', 'aura-drift', 'music-player', 'startrader', 'unkernel']);
+    const SESSION_SKIP_APP_IDS = new Set(['sip-phone', 'live-speech', 'quick-connect', 'galaxa-deluxe', 'aura-drift', 'aura-saga', 'music-player', 'startrader', 'unkernel']);
     const SESSION_CONTEXT_KEYS = ['path', 'category', 'flowId', 'dashboard_id', 'page_id'];
     // Keys with a fixed id shape are only saved and restored when they match it.
     const SESSION_CONTEXT_PATTERNS = {
```

- [ ] **Step 8: Add the app name and the load-failure line to the 16 desktop locale files**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/lang/desktop/cs.json b/ui/lang/desktop/cs.json
index 879da49fa..b175fca3e 100644
--- a/ui/lang/desktop/cs.json
+++ b/ui/lang/desktop/cs.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "AuraSaga se nepodařilo načíst.",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "Závody shora s fyzikou pneumatik, rozsáhlými tratěmi a volitelnými zbraněmi.",
   "aura_drift.quick_race": "Rychlý závod",
```

```diff
diff --git a/ui/lang/desktop/da.json b/ui/lang/desktop/da.json
index 763129114..d6128e3b8 100644
--- a/ui/lang/desktop/da.json
+++ b/ui/lang/desktop/da.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "AuraSaga kunne ikke indlæses.",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "Top-down ræs med dækfysik, store baner og valgfrie våben.",
   "aura_drift.quick_race": "Hurtigt løb",
```

```diff
diff --git a/ui/lang/desktop/de.json b/ui/lang/desktop/de.json
index 33d9a6503..aa614ea92 100644
--- a/ui/lang/desktop/de.json
+++ b/ui/lang/desktop/de.json
@@ -12395,6 +12395,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "AuraSaga konnte nicht geladen werden.",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "Top-Down-Rennen mit echter Reifenphysik, großen Strecken und Waffen nach Wahl.",
   "aura_drift.quick_race": "Schnellrennen",
```

```diff
diff --git a/ui/lang/desktop/el.json b/ui/lang/desktop/el.json
index 98abb021f..8054089bb 100644
--- a/ui/lang/desktop/el.json
+++ b/ui/lang/desktop/el.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "Δεν ήταν δυνατή η φόρτωση του AuraSaga.",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "Αγώνες από ψηλά με φυσική ελαστικών, μεγάλες διαδρομές και προαιρετικά όπλα.",
   "aura_drift.quick_race": "Γρήγορος αγώνας",
```

```diff
diff --git a/ui/lang/desktop/en.json b/ui/lang/desktop/en.json
index 21c34465d..fc019b052 100644
--- a/ui/lang/desktop/en.json
+++ b/ui/lang/desktop/en.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "AuraSaga could not be loaded.",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "Top-down racing with real tyre physics, huge tracks and optional weapons.",
   "aura_drift.quick_race": "Quick race",
```

```diff
diff --git a/ui/lang/desktop/es.json b/ui/lang/desktop/es.json
index 07014a0b5..10aac2072 100644
--- a/ui/lang/desktop/es.json
+++ b/ui/lang/desktop/es.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "No se pudo cargar AuraSaga.",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "Carreras cenitales con física de neumáticos, circuitos enormes y armas opcionales.",
   "aura_drift.quick_race": "Carrera rápida",
```

```diff
diff --git a/ui/lang/desktop/fr.json b/ui/lang/desktop/fr.json
index e25ca45fa..57924d939 100644
--- a/ui/lang/desktop/fr.json
+++ b/ui/lang/desktop/fr.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "Impossible de charger AuraSaga.",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "Course vue de dessus avec physique des pneus, grands circuits et armes optionnelles.",
   "aura_drift.quick_race": "Course rapide",
```

```diff
diff --git a/ui/lang/desktop/hi.json b/ui/lang/desktop/hi.json
index b453fd856..875eb9903 100644
--- a/ui/lang/desktop/hi.json
+++ b/ui/lang/desktop/hi.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "AuraSaga लोड नहीं हो सका।",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "टायर भौतिकी, विशाल ट्रैक और वैकल्पिक हथियारों के साथ ऊपर से दिखने वाली रेसिंग।",
   "aura_drift.quick_race": "त्वरित रेस",
```

```diff
diff --git a/ui/lang/desktop/it.json b/ui/lang/desktop/it.json
index c1b3f15e5..6c6a417d3 100644
--- a/ui/lang/desktop/it.json
+++ b/ui/lang/desktop/it.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "Impossibile caricare AuraSaga.",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "Corse dall'alto con fisica degli pneumatici, grandi tracciati e armi opzionali.",
   "aura_drift.quick_race": "Gara rapida",
```

```diff
diff --git a/ui/lang/desktop/ja.json b/ui/lang/desktop/ja.json
index 08c44b1dd..61205a093 100644
--- a/ui/lang/desktop/ja.json
+++ b/ui/lang/desktop/ja.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "AuraSaga を読み込めませんでした。",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "タイヤ物理と広大なコース、オプションの武器を備えたトップダウンレース。",
   "aura_drift.quick_race": "クイックレース",
```

```diff
diff --git a/ui/lang/desktop/nl.json b/ui/lang/desktop/nl.json
index 45ea4488a..d48c3731b 100644
--- a/ui/lang/desktop/nl.json
+++ b/ui/lang/desktop/nl.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "AuraSaga kon niet worden geladen.",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "Top-down racen met echte bandenfysica, grote circuits en optionele wapens.",
   "aura_drift.quick_race": "Snelle race",
```

```diff
diff --git a/ui/lang/desktop/no.json b/ui/lang/desktop/no.json
index 7982a2fc6..049937fce 100644
--- a/ui/lang/desktop/no.json
+++ b/ui/lang/desktop/no.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "Kunne ikke laste AuraSaga.",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "Top-down-løp med dekkfysikk, store baner og valgfrie våpen.",
   "aura_drift.quick_race": "Hurtigløp",
```

```diff
diff --git a/ui/lang/desktop/pl.json b/ui/lang/desktop/pl.json
index 8e69c5dcf..8d2d7c601 100644
--- a/ui/lang/desktop/pl.json
+++ b/ui/lang/desktop/pl.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "Nie udało się wczytać AuraSaga.",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "Wyścigi z góry z fizyką opon, rozległymi trasami i opcjonalną bronią.",
   "aura_drift.quick_race": "Szybki wyścig",
```

```diff
diff --git a/ui/lang/desktop/pt.json b/ui/lang/desktop/pt.json
index 063da2ea6..3dfeb8678 100644
--- a/ui/lang/desktop/pt.json
+++ b/ui/lang/desktop/pt.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "Não foi possível carregar o AuraSaga.",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "Corridas de cima com física de pneus, pistas enormes e armas opcionais.",
   "aura_drift.quick_race": "Corrida rápida",
```

```diff
diff --git a/ui/lang/desktop/sv.json b/ui/lang/desktop/sv.json
index 1250413ff..6135d1397 100644
--- a/ui/lang/desktop/sv.json
+++ b/ui/lang/desktop/sv.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "AuraSaga kunde inte läsas in.",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "Topplopp med däckfysik, stora banor och valfria vapen.",
   "aura_drift.quick_race": "Snabblopp",
```

```diff
diff --git a/ui/lang/desktop/zh.json b/ui/lang/desktop/zh.json
index 2b171f0a2..624ba87e7 100644
--- a/ui/lang/desktop/zh.json
+++ b/ui/lang/desktop/zh.json
@@ -12393,6 +12393,8 @@
   "desktop.app_aura_drift": "Aura Drift",
   "desktop.app_runenpfad": "Runenpfad",
   "desktop.app_startrader": "StarTrader",
+  "desktop.app_aura_saga": "AuraSaga",
+  "desktop.aura_saga_load_failed": "无法加载 AuraSaga。",
   "aura_drift.title": "Aura Drift",
   "aura_drift.subtitle": "带真实轮胎物理、大型赛道和可选武器的俯视赛车。",
   "aura_drift.quick_race": "快速比赛",
```

- [ ] **Step 9: Rebuild the desktop bundle and check all bundles**

Run: `npm run build:ui`

Expected: exit code 0. It rewrites `ui/js/desktop/bundles/main.bundle.js`, which contains the five core files.

Run: `npm run check:ui`

Expected: exit code 0.

- [ ] **Step 10: Run the guards and the desktop tests that read the registration tables**

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

Run: `! go test ./ui -run '^(TestDesktopBuiltinAppNamesExistInAllLanguages|TestDesktopAppMaterialsAdoptedByApps|TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget|TestVirtualDesktopJSUsesSemanticChunkNames|TestDesktopAppIconMarkupCallsPassAnExplicitSize|TestDesktopStartMenuCategoriesStayInSync)$' -count=1 2>&1 | grep -iE "aura[-_]saga"`

Expected: exit code 0. It prints nothing: none of these tests names the new app. They may fail for other apps; that is not part of this plan.

Run: `go test ./internal/desktop -run "^TestBuiltinAppsCarryStartMenuCategories$" -count=1`

Expected: exit code 0.

- [ ] **Step 11: Run the whole AuraSaga chain**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 295 lines that start with `PASS`.

- [ ] **Step 12: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add ui/desktop_aura_saga_registration_test.go ui/css/desktop-app-aura-saga.css ui/img/desktop-icons/aura-saga.svg internal/desktop/types.go ui/js/desktop/core/module-loader.js ui/js/desktop/core/desktop-foundation.js ui/js/desktop/core/menus-and-routing.js ui/js/desktop/core/window-shell-runtime.js ui/js/desktop/core/session-runtime.js ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json ui/js/desktop/bundles/main.bundle.js
git diff --cached --name-only
git commit -m "feat(aura-saga): stylesheet, icon and desktop registration" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/desktop_aura_saga_registration_test.go ui/css/desktop-app-aura-saga.css ui/img/desktop-icons/aura-saga.svg internal/desktop/types.go ui/js/desktop/core/module-loader.js ui/js/desktop/core/desktop-foundation.js ui/js/desktop/core/menus-and-routing.js ui/js/desktop/core/window-shell-runtime.js ui/js/desktop/core/session-runtime.js ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json ui/js/desktop/bundles/main.bundle.js
```
