package ui

import (
	"encoding/json"
	"os"
	"regexp"
	"strings"
	"testing"

	"aurago/internal/desktop"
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
	return strings.ReplaceAll(string(raw), "\r\n", "\n")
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
		"grid-template-rows: auto auto minmax(0, 1fr) 6px var(--wb-console, 150px);",
		"grid-template-columns: var(--wb-side) var(--wb-cols, 52fr 6px 48fr);",
		".wb-divider {",
		".wb-export {",
		".wb-feature img {",
		"@container (max-width: 550px)",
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

// The desktop shell knows WasBas (Part 0 sections 8.5 and 8.6, P2-12, P2-28). This covers the BuiltinApps row, the
// module loader entry (stylesheet, the scripts in the frozen order, the i18n section) and the routing branch with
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
	if !strings.Contains(line, "styles: appStyles('/css/desktop-app-wasbas.css', '/css/wasbas-forms.css', '/css/desktop-app-wasbas-designer.css'),") {
		t.Errorf("the wasbas loader entry must load /css/desktop-app-wasbas.css through appStyles: %s", line)
	}
	want := []string{
		"/js/desktop/apps/wasbas/wasbas-lang.js",
		"/js/desktop/apps/wasbas/wasbas-editor.js",
		"/js/desktop/apps/wasbas/wasbas-check.js",
		"/js/desktop/apps/wasbas/wasbas-devices.js",
		"/js/desktop/apps/wasbas/wasbas-models.js",
		"/js/desktop/apps/wasbas/wasbas-run.js",
		"/js/desktop/apps/wasbas/wasbas-project.js",
		"/js/desktop/apps/wasbas/wasbas-console.js",
		"/js/desktop/apps/wasbas/wasbas-examples.js",
		"/js/desktop/apps/wasbas/wasbas-layout.js",
		"/js/desktop/apps/wasbas/wasbas-library.js",
		"/js/desktop/apps/wasbas/wasbas-commands.js",
		"/js/desktop/apps/wasbas/wasbas-agent.js",
		"/js/desktop/apps/wasbas/wasbas-export.js",
		"/js/wasbas/runtime/gui.js",
		"/js/desktop/apps/wasbas/wasbas-form-source.js",
		"/js/desktop/apps/wasbas/wasbas-designer-catalog.js",
		"/js/desktop/apps/wasbas/wasbas-designer-geometry.js",
		"/js/desktop/apps/wasbas/wasbas-designer-templates.js",
		"/js/desktop/apps/wasbas/wasbas-designer-gestures.js",
		"/js/desktop/apps/wasbas/wasbas-designer-canvas.js",
		"/js/desktop/apps/wasbas/wasbas-designer-palette.js",
		"/js/desktop/apps/wasbas/wasbas-designer-editors.js",
		"/js/desktop/apps/wasbas/wasbas-designer-inspector.js",
		"/js/desktop/apps/wasbas/wasbas-designer-tabs.js",
		"/js/desktop/apps/wasbas/wasbas-designer.js",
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
		"IDE.createConsole(nodes['console-host'], { t, onJump: jumpTo, onHelp: openHandbook })",
		"onHelp: word => act(() => helpFor(word))",
		"const MANUAL_INDEX_URL = '/wasbas-manual/index.json';",
		"ctx.openApp('wasbas-manual', anchor ? { anchor } : {});",
		"loadProject({ root: null, single: false, preview: true, entry: '', title, assets }, files);",
		"util.catalogAssets(source.assets)",
		"act(library.insertAsset)",
		"projectAssets: state.project.assets",
		"IDE.createExamples(nodes['examples-host'], {",
		"IDE.createRunner({ host: nodes.runner, api, t, onStdout, onStatus, onExit, onShortcut, onBuild, assetRoot, onAudioBlocked, onStoreError,",
		"micButton: nodes.mic, onMicError:",
		"toolButton('mic', t('wasbas.toolbar.mic'), t('wasbas.toolbar.mic_off'), 'mic')",
		"toolButton('cam', t('wasbas.toolbar.cam'), t('wasbas.toolbar.cam_off'), 'cam')",
		"IDE.createEditor(host, {",
		"getFiles: projectFiles,",
		"return { files: state.buffers.map(buf => ({ path: buf.path, text: buf.text })), entry: '' };",
		"await runner.run({ files: request.files, entry: '', profile, assets: state.project.assets });",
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

// The WasBas Handbook (handbook Part 0 section 8) is registered like WasBas: the BuiltinApps row, the loader entry
// (the mono font, the content and window stylesheets, the app root as the last script), the i18n section, the routing
// branch with the WasBas context, the window presets, the reuse hooks (a handbook anchor, a WasBas source), the
// session key anchor, and the shipped directory without .pdf files (H-19). Every core marker must also be in main.bundle.js.
func TestDesktopWasBasManualRegistration(t *testing.T) {
	found := false
	for _, app := range desktop.BuiltinApps() {
		if app.ID != "wasbas-manual" {
			continue
		}
		found = true
		if app.Name != "WasBas Handbook" || app.Icon != "wasbas-manual" || app.Entry != "builtin://wasbas-manual" || app.Runtime != desktop.BuiltinRuntime || app.Category != "dev" || app.Metadata["logo_path"] != "/img/desktop-icons/wasbas-manual.svg" {
			t.Errorf("wasbas-manual row has wrong fields: %+v", app)
		}
	}
	if !found {
		t.Fatal("desktop.BuiltinApps() has no wasbas-manual row")
	}

	loader := wasbasRegRead(t, "js/desktop/core/module-loader.js")
	for _, marker := range []string{
		"\n        'wasbas-manual': { styles: appStyles('/fonts/jetbrains-mono.css', '/css/wasbas-manual-content.css', '/css/desktop-app-wasbas-manual.css'), scripts: [",
		"scripts: ['/js/desktop/apps/wasbas-manual/wasbas-manual-search.js', '/js/desktop/apps/wasbas-manual/wasbas-manual-view.js', '/js/desktop/apps/wasbas-manual/wasbas-manual.js'] },",
		"\n        'wasbas-manual': ['wasbas'],",
	} {
		if !strings.Contains(loader, marker) {
			t.Errorf("module-loader.js lacks %q", marker)
		}
	}
	// Handbook CR-M3-3: the print HTML imports the content sheet into a cascade layer, so the sheet must not use
	// !important (it would beat the unlayered print rules) or @page, and it keeps the tokens on .wbm-root (section 7.2).
	content := wasbasRegRead(t, "css/wasbas-manual-content.css")
	if strings.Contains(content, "!important") || strings.Contains(content, "@page") || !strings.Contains(content, ".wbm-root {\n    --wbm-bg: #ffffff;") || !strings.Contains(content, ".wbm-root[data-scheme=\"dark\"] {") {
		t.Error("css/wasbas-manual-content.css: no !important, no @page, and the light and dark tokens on .wbm-root (handbook section 7.2, CR-M3-3)")
	}

	bundle := wasbasRegRead(t, "js/desktop/bundles/main.bundle.js")
	for file, list := range map[string][]string{
		"js/desktop/core/desktop-foundation.js": {
			"'wasbas-manual': 'WasBasManualApp',",
		},
		"js/desktop/core/menus-and-routing.js": {
			"if (appId === 'wasbas-manual') {",
			"window.AuraDesktopModules.loadAppScript('wasbas-manual').then(() => renderAppContent(id, appId, context))",
			"return window.WasBasManualApp.render(contentEl(id), id, Object.assign({}, context || {}, {",
		},
		"js/desktop/core/window-shell-runtime.js": {
			"'wasbas-manual': { width: 1180, height: 800 },",
			"if (appId === 'wasbas-manual') return { width: 420, height: 360 };",
			"if (appId === 'wasbas' && context && context.source && typeof context.source === 'object' && window.WasBasApp && typeof window.WasBasApp.open === 'function') window.WasBasApp.open(existing.id, { source: context.source });",
			"if (appId === 'wasbas-manual' && context && typeof context.anchor === 'string' && context.anchor && window.WasBasManualApp && typeof window.WasBasManualApp.open === 'function') window.WasBasManualApp.open(existing.id, { anchor: context.anchor });",
		},
		"js/desktop/core/session-runtime.js": {
			"const SESSION_CONTEXT_KEYS = ['path', 'category', 'flowId', 'dashboard_id', 'page_id', 'anchor'];",
			"anchor: /^(?:[a-z0-9][a-z0-9-]{0,127}|search:",
		},
	} {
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

	var pack struct {
		Roots []struct {
			Source      string   `json:"source"`
			Directories []string `json:"directories"`
			Extensions  []string `json:"extensions"`
		} `json:"roots"`
	}
	if err := json.Unmarshal([]byte(wasbasRegRead(t, "../assets/web-assets.json")), &pack); err != nil {
		t.Fatalf("parse assets/web-assets.json: %v", err)
	}
	has := func(list []string, want string) bool {
		for _, item := range list {
			if item == want {
				return true
			}
		}
		return false
	}
	shipped := false
	for _, root := range pack.Roots {
		if root.Source == "ui" {
			shipped = has(root.Directories, "wasbas-manual") && !has(root.Extensions, ".pdf")
		}
	}
	if !shipped {
		t.Error("assets/web-assets.json: the ui root must ship the wasbas-manual directory and no .pdf files; the handbook PDF opens from GitHub (handbook Part 0 H-19)")
	}
}
