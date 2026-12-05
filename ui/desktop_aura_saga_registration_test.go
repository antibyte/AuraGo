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
