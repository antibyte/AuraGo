package ui

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"

	"aurago/internal/desktop"
)

// StarTrader guards. The game is a folder of classic scripts that assets/startrader/modules.json lists in load order;
// these tests check the registration, the module list, the offline and DOM rules, the stylesheets, the class prefixes
// and the locale files. Files that are listed but not yet written are reported through t.Log while the environment
// variable STARTRADER_ALLOW_MISSING=1 is set (development) and fail otherwise.

var startraderLocales = []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}

type startraderModule struct{ File, WP, Kind string }

var startraderKeyRE = regexp.MustCompile(`^startrader(\.[A-Za-z0-9_]+){2,}$`)

const (
	startraderModuleDir    = "js/desktop/apps/startrader"
	startraderModuleCount  = 133
	startraderCoreCount    = 56
	startraderMinEnKeys    = 900
	startraderMaxIconBytes = 8192
)

var startraderStylesheets = []string{
	"css/desktop-app-startrader.css",
	"css/desktop-app-startrader-hub.css",
	"css/desktop-app-startrader-screens.css",
	"css/desktop-app-startrader-talk.css",
	"css/desktop-app-startrader-map.css",
	"css/desktop-app-startrader-flight.css",
	"css/desktop-app-startrader-life.css",
	"css/desktop-app-startrader-bar.css",
}

type startraderManifest struct {
	Version   int                `json:"version"`
	Vendor    []string           `json:"vendor"`
	Base      string             `json:"base"`
	Modules   []startraderModule `json:"modules"`
	FrameOnly []string           `json:"frameOnly"`
}

func loadStarTraderManifest(t *testing.T) startraderManifest {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("..", "assets", "startrader", "modules.json"))
	if err != nil {
		t.Fatalf("read assets/startrader/modules.json: %v", err)
	}
	var manifest startraderManifest
	if err := json.Unmarshal(raw, &manifest); err != nil {
		t.Fatalf("parse assets/startrader/modules.json: %v", err)
	}
	return manifest
}

func loadStarTraderModules(t *testing.T) []startraderModule {
	t.Helper()
	return loadStarTraderManifest(t).Modules
}

// startraderMissing reports a file that is listed but not on disk yet.
func startraderMissing(t *testing.T, format string, args ...any) {
	t.Helper()
	if os.Getenv("STARTRADER_ALLOW_MISSING") == "1" {
		t.Logf("pending (STARTRADER_ALLOW_MISSING=1): "+format, args...)
		return
	}
	t.Errorf(format+" (set STARTRADER_ALLOW_MISSING=1 while the game is still being written)", args...)
}

func startraderRead(t *testing.T, rel string) (string, bool) {
	t.Helper()
	raw, err := os.ReadFile(rel)
	if err != nil {
		if os.IsNotExist(err) {
			return "", false
		}
		t.Fatalf("read %s: %v", rel, err)
	}
	return string(raw), true
}

// startraderStripJSComments removes // and /* */ comments but keeps string, template and regular expression
// literals intact enough for identifier scans. Lines are preserved.
func startraderStripJSComments(src string) string {
	var out strings.Builder
	n := len(src)
	for i := 0; i < n; i++ {
		c := src[i]
		switch {
		case c == '/' && i+1 < n && src[i+1] == '/':
			for i < n && src[i] != '\n' {
				i++
			}
			if i < n {
				out.WriteByte('\n')
			}
		case c == '/' && i+1 < n && src[i+1] == '*':
			i += 2
			for i+1 < n && !(src[i] == '*' && src[i+1] == '/') {
				if src[i] == '\n' {
					out.WriteByte('\n')
				}
				i++
			}
			i++
		case c == '\'' || c == '"' || c == '`':
			quote := c
			out.WriteByte(c)
			i++
			for i < n && src[i] != quote {
				if src[i] == '\\' && i+1 < n {
					out.WriteByte(src[i])
					i++
				}
				if quote != '`' && src[i] == '\n' {
					break
				}
				out.WriteByte(src[i])
				i++
			}
			if i < n {
				out.WriteByte(src[i])
			}
		default:
			out.WriteByte(c)
		}
	}
	return out.String()
}

func startraderGameFiles(t *testing.T) []string {
	t.Helper()
	entries, err := os.ReadDir(startraderModuleDir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		t.Fatalf("read %s: %v", startraderModuleDir, err)
	}
	var files []string
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".js") {
			files = append(files, e.Name())
		}
	}
	sort.Strings(files)
	return files
}

func TestStarTraderRegistration(t *testing.T) {
	manifest := loadStarTraderManifest(t)

	var row *desktop.AppManifest
	for _, app := range desktop.BuiltinApps() {
		if app.ID == "startrader" {
			a := app
			row = &a
		}
	}
	if row == nil {
		t.Fatal("desktop.BuiltinApps() has no startrader row")
	}
	if row.Name != "StarTrader" || row.Version != "1.0.0" || row.Icon != "startrader" || row.Entry != "builtin://startrader" ||
		row.Runtime != desktop.BuiltinRuntime || row.Category != "games" {
		t.Errorf("startrader row has wrong fields: %+v", *row)
	}
	if row.Metadata["open_maximized"] != "true" || row.Metadata["logo_path"] != "/img/desktop-icons/startrader.svg" {
		t.Errorf("startrader row metadata is wrong: %v", row.Metadata)
	}

	icon, ok := startraderRead(t, "img/desktop-icons/startrader.svg")
	if !ok {
		t.Fatal("img/desktop-icons/startrader.svg is missing")
	}
	if len(icon) >= startraderMaxIconBytes {
		t.Errorf("icon is %d bytes, limit %d", len(icon), startraderMaxIconBytes)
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

	loader, _ := startraderRead(t, "js/desktop/core/module-loader.js")
	at := strings.Index(loader, "startrader: {")
	if at < 0 {
		t.Fatal("module-loader.js has no startrader: { block")
	}
	block := loader[at:]
	if end := strings.Index(block, "\n        },"); end > 0 {
		block = block[:end]
	}
	for _, sheet := range startraderStylesheets {
		if !strings.Contains(block, "'/"+sheet+"'") {
			t.Errorf("module-loader startrader block lacks /%s", sheet)
		}
	}
	var want []string
	want = append(want, manifest.Vendor...)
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

	for _, m := range manifest.Modules {
		if _, err := os.Stat(filepath.Join(startraderModuleDir, m.File)); err != nil {
			startraderMissing(t, "module %s is listed but not on disk", m.File)
		}
	}
	for _, sheet := range startraderStylesheets {
		if _, err := os.Stat(sheet); err != nil {
			startraderMissing(t, "stylesheet %s is loaded but not on disk", sheet)
		}
	}

	needs := map[string][]string{
		"js/desktop/core/menus-and-routing.js":     {"if (appId === 'startrader')", "StarTraderApp.render"},
		"js/desktop/core/desktop-foundation.js":    {"startrader: 'StarTraderApp'", "startrader: 'ST'"},
		"js/desktop/core/window-shell-runtime.js":  {"startrader: { width: 1280, height: 800 }"},
		"js/desktop/bundles/main.bundle.js":        {"if (appId === 'startrader')", "startrader: 'StarTraderApp'", "startrader: { width: 1280, height: 800 }"},
		"desktop_app_materials_test.go":            {"/css/desktop-app-startrader-flight.css"},
		"../assets/startrader/modules.json":        {`"strudel-player.js"`},
		"../scripts/startrader-i18n.mjs":           {"export function build"},
		"../scripts/startrader-dev-server.mjs":     {"/harness/modules.json", "fill: true"},
		"testdata/startrader-harness.html":         {"StarTraderApp.render", "harness-out"},
		"../scripts/test-startrader-assets.mjs":    {"--allow-missing"},
		"../package.json":                          {`"test:startrader"`},
		"../internal/server/startrader_strudel.go": {"startraderStrudelPath"},
	}
	for file, parts := range needs {
		text, found := startraderRead(t, file)
		if !found {
			t.Errorf("%s is missing", file)
			continue
		}
		for _, part := range parts {
			if !strings.Contains(text, part) {
				t.Errorf("%s does not contain %q", file, part)
			}
		}
	}
	session, _ := startraderRead(t, "js/desktop/core/session-runtime.js")
	if first := strings.SplitN(session, "\n", 2)[0]; !strings.Contains(first, "'startrader'") {
		t.Error("session-runtime.js line 1 must list 'startrader'")
	}

	for _, code := range startraderLocales {
		raw, found := startraderRead(t, "lang/desktop/"+code+".json")
		if !found {
			t.Errorf("lang/desktop/%s.json is missing", code)
			continue
		}
		var values map[string]string
		if err := json.Unmarshal([]byte(raw), &values); err != nil {
			t.Errorf("parse lang/desktop/%s.json: %v", code, err)
			continue
		}
		if values["desktop.app_startrader"] != "StarTrader" {
			t.Errorf("lang/desktop/%s.json: desktop.app_startrader = %q, want StarTrader", code, values["desktop.app_startrader"])
		}
	}

	if raw, found := startraderRead(t, "lang/startrader/en.json"); !found {
		startraderMissing(t, "lang/startrader/en.json is missing (run node scripts/startrader-i18n.mjs)")
	} else {
		var en map[string]string
		if err := json.Unmarshal([]byte(raw), &en); err != nil {
			t.Fatalf("parse lang/startrader/en.json: %v", err)
		}
		if len(en) < startraderMinEnKeys {
			startraderMissing(t, "lang/startrader/en.json has %d keys, at least %d are required", len(en), startraderMinEnKeys)
		}
	}
}

var startraderForbidden = []struct {
	re   *regexp.Regexp
	name string
}{
	{regexp.MustCompile(`\.innerHTML\b`), ".innerHTML"},
	{regexp.MustCompile(`\bouterHTML\b`), "outerHTML"},
	{regexp.MustCompile(`\binsertAdjacentHTML\b`), "insertAdjacentHTML"},
	{regexp.MustCompile(`\bdocument\.write\b`), "document.write"},
	{regexp.MustCompile(`http://`), "http://"},
	{regexp.MustCompile(`https://`), "https://"},
	{regexp.MustCompile(`\bimport\s*\(`), "import("},
	{regexp.MustCompile(`\beval\s*\(`), "eval("},
	{regexp.MustCompile(`\bnew\s+Function\b`), "new Function"},
	{regexp.MustCompile(`\bXMLHttpRequest\b`), "XMLHttpRequest"},
}

var startraderFetchRE = regexp.MustCompile(`\bfetch\s*\(`)

var startraderFetchAllowed = map[string]bool{"art.js": true, "models.js": true, "app.js": true}

func TestStarTraderModulesExistAndStayOffline(t *testing.T) {
	manifest := loadStarTraderManifest(t)
	if manifest.Version != 1 {
		t.Errorf("modules.json version = %d, want 1", manifest.Version)
	}
	if manifest.Base != "/"+startraderModuleDir+"/" {
		t.Errorf("modules.json base = %q", manifest.Base)
	}
	if len(manifest.Vendor) != 1 || manifest.Vendor[0] != "/js/vendor/aura-drift/three-runtime.js" {
		t.Errorf("modules.json vendor = %v", manifest.Vendor)
	}
	if len(manifest.Modules) != startraderModuleCount {
		t.Errorf("modules.json has %d rows, want %d", len(manifest.Modules), startraderModuleCount)
	}
	nameRE := regexp.MustCompile(`^[a-z0-9-]+\.js$`)
	seen := map[string]bool{}
	core := 0
	listed := map[string]bool{}
	for _, m := range manifest.Modules {
		if !nameRE.MatchString(m.File) {
			t.Errorf("modules.json: bad file name %q", m.File)
		}
		if seen[m.File] {
			t.Errorf("modules.json: %s appears twice", m.File)
		}
		seen[m.File] = true
		listed[m.File] = true
		if m.Kind != "core" && m.Kind != "dom" {
			t.Errorf("modules.json: %s has kind %q", m.File, m.Kind)
		}
		if m.Kind == "core" {
			core++
		}
		if len(m.WP) != 1 || m.WP[0] < 'A' || m.WP[0] > 'L' {
			t.Errorf("modules.json: %s has wp %q, want a letter A to L", m.File, m.WP)
		}
	}
	if core != startraderCoreCount {
		t.Errorf("modules.json has %d core rows, want %d", core, startraderCoreCount)
	}
	for _, f := range manifest.FrameOnly {
		listed[f] = true
	}
	if last := manifest.Modules[len(manifest.Modules)-1].File; last != "app.js" {
		t.Errorf("app.js must be the last module, found %s", last)
	}

	for _, name := range startraderGameFiles(t) {
		if !listed[name] {
			t.Errorf("%s is in %s but not listed in modules.json (report a split before committing it)", name, startraderModuleDir)
		}
	}

	var names []string
	for _, m := range manifest.Modules {
		names = append(names, m.File)
	}
	names = append(names, manifest.FrameOnly...)
	for _, name := range names {
		src, ok := startraderRead(t, filepath.Join(startraderModuleDir, name))
		if !ok {
			startraderMissing(t, "%s is listed but not on disk", name)
			continue
		}
		lines := strings.Count(src, "\n")
		if !strings.HasSuffix(src, "\n") {
			lines++
		}
		if lines >= 1100 {
			t.Errorf("%s has %d lines, the hard limit is below 1100", name, lines)
		} else if lines >= 1000 {
			t.Logf("warning: %s has %d lines (split it before it reaches 1100)", name, lines)
		}
		if startraderContains(manifest.FrameOnly, name) {
			if !strings.HasPrefix(src, "// SPDX-License-Identifier: AGPL-3.0-or-later") {
				t.Errorf("%s must begin with the AGPL SPDX line", name)
			}
		} else if !strings.HasPrefix(src, "/* StarTrader ") {
			t.Errorf("%s must start with /* StarTrader ", name)
		}
		for _, f := range startraderForbidden {
			if loc := f.re.FindStringIndex(src); loc != nil {
				t.Errorf("%s:%d contains forbidden %s", name, 1+strings.Count(src[:loc[0]], "\n"), f.name)
			}
		}
		if loc := startraderFetchRE.FindStringIndex(src); loc != nil {
			if startraderContains(manifest.FrameOnly, name) || !startraderFetchAllowed[name] {
				t.Errorf("%s:%d calls fetch( (allowed only in art.js, models.js and app.js)", name, 1+strings.Count(src[:loc[0]], "\n"))
			}
		}
	}
}

func startraderContains(list []string, v string) bool {
	for _, item := range list {
		if item == v {
			return true
		}
	}
	return false
}

var startraderCoreForbidden = []string{"window.", "document.", "Math.random", "Date.now", "performance.now", "setTimeout", "setInterval", "requestAnimationFrame", "localStorage"}

func TestStarTraderCoreModulesAreDOMFree(t *testing.T) {
	for _, m := range loadStarTraderModules(t) {
		if m.Kind != "core" {
			continue
		}
		src, ok := startraderRead(t, filepath.Join(startraderModuleDir, m.File))
		if !ok {
			startraderMissing(t, "core module %s is listed but not on disk", m.File)
			continue
		}
		code := startraderStripJSComments(src)
		for _, id := range startraderCoreForbidden {
			if i := strings.Index(code, id); i >= 0 {
				t.Errorf("core module %s:%d uses %s", m.File, 1+strings.Count(code[:i], "\n"), id)
			}
		}
	}
}

var (
	startraderClassLeakRE = regexp.MustCompile(`(^|[^A-Za-z0-9_-])\.(cc|ad)-[a-z]`)
	startraderURLRE       = regexp.MustCompile(`url\(\s*['"]?([^'")]*)`)
	startraderCommentRE   = regexp.MustCompile(`(?s)/\*.*?\*/`)
)

const startraderMotionMedia = "(prefers-reduced-motion: no-preference)"

// startraderSplitTop cuts s at top-level occurrences of sep (outside (), [] and quotes).
func startraderSplitTop(s string, sep byte) []string {
	var parts []string
	depth := 0
	var quote byte
	start := 0
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch {
		case quote != 0:
			if c == '\\' {
				i++
			} else if c == quote {
				quote = 0
			}
		case c == '\'' || c == '"':
			quote = c
		case c == '(' || c == '[':
			depth++
		case c == ')' || c == ']':
			depth--
		case c == sep && depth == 0:
			parts = append(parts, s[start:i])
			start = i + 1
		}
	}
	return append(parts, s[start:])
}

// startraderWalkCSS checks one block of a stylesheet. media holds the at-rule conditions around it, selectors the
// selector list of the style rule that owns the block (nil at top level).
func startraderWalkCSS(t *testing.T, name, css, media string, selectors []string, nested bool) {
	t.Helper()
	i := 0
	n := len(css)
	for i < n {
		for i < n && strings.ContainsRune(" \t\r\n", rune(css[i])) {
			i++
		}
		if i >= n {
			return
		}
		start := i
		depth := 0
		var quote byte
		end := -1
		brace := false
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
			} else if depth == 0 && (c == ';' || c == '{') {
				end = i
				brace = c == '{'
				break
			}
		}
		if end < 0 {
			end = n
		}
		prelude := strings.TrimSpace(css[start:end])
		i = end + 1
		if !brace {
			if prelude == "" {
				continue
			}
			if strings.HasPrefix(prelude, "@import") {
				t.Errorf("%s: @import is not allowed", name)
				continue
			}
			if nested || selectors != nil {
				startraderCheckDeclaration(t, name, prelude, media, selectors)
			}
			continue
		}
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
			word := strings.ToLower(strings.FieldsFunc(prelude[1:], func(r rune) bool { return r == ' ' || r == '(' || r == '{' })[0])
			switch word {
			case "media", "supports", "layer", "container":
				cond := prelude
				if media != "" {
					cond = media + " and " + prelude
				}
				startraderWalkCSS(t, name, body, cond, selectors, nested)
			case "keyframes", "-webkit-keyframes":
				// motion definitions are scoped by the media block that uses them
			case "font-face":
				// url() targets are checked on the whole sheet
			default:
				t.Errorf("%s: unsupported at-rule %q", name, prelude)
			}
			continue
		}
		var list []string
		for _, sel := range startraderSplitTop(prelude, ',') {
			sel = strings.TrimSpace(sel)
			list = append(list, sel)
			if !nested && !strings.HasPrefix(sel, ".stt-app") {
				t.Errorf("%s: selector %q does not start with .stt-app", name, sel)
			}
		}
		startraderWalkCSS(t, name, body, media, list, true)
	}
}

func startraderCheckDeclaration(t *testing.T, name, decl, media string, selectors []string) {
	t.Helper()
	colon := strings.IndexByte(decl, ':')
	if colon < 0 {
		return
	}
	prop := strings.ToLower(strings.TrimSpace(decl[:colon]))
	if prop == "transition" || prop == "animation" || strings.HasPrefix(prop, "transition-") || strings.HasPrefix(prop, "animation-") {
		if !strings.Contains(media, startraderMotionMedia) {
			t.Errorf("%s: %s of %v sits outside @media %s", name, prop, selectors, startraderMotionMedia)
		}
	}
	if strings.Contains(decl, "!important") {
		for _, sel := range selectors {
			if !strings.Contains(sel, "[hidden]") {
				t.Errorf("%s: !important in %q (only [hidden] rules may use it)", name, sel)
			}
		}
	}
}

func TestStarTraderStylesheetsAreScoped(t *testing.T) {
	for _, rel := range startraderStylesheets {
		raw, ok := startraderRead(t, rel)
		if !ok {
			startraderMissing(t, "stylesheet %s is loaded but not on disk", rel)
			continue
		}
		css := startraderCommentRE.ReplaceAllString(raw, "")
		if strings.Contains(css, "@import") {
			t.Errorf("%s: @import is not allowed", rel)
		}
		for _, m := range startraderURLRE.FindAllStringSubmatch(css, -1) {
			target := strings.TrimSpace(m[1])
			if strings.Contains(target, "://") || strings.HasPrefix(target, "//") {
				t.Errorf("%s: remote url(%s)", rel, target)
			}
		}
		if strings.Contains(css, "--vd-mat-") {
			t.Errorf("%s: reads --vd-mat- tokens (the StarTrader sheets are theme-independent)", rel)
		}
		if strings.Contains(css, "[data-theme") {
			t.Errorf("%s: uses [data-theme", rel)
		}
		if m := startraderClassLeakRE.FindString(css); m != "" {
			t.Errorf("%s: uses a class of another app (%q)", rel, m)
		}
		startraderWalkCSS(t, rel, css, "", nil, false)
	}
}

var (
	startraderClassAssignRE = regexp.MustCompile(`(?:className|class)\s*[:=]\s*'([^']*)'`)
	startraderClassListRE   = regexp.MustCompile(`classList\.(?:add|remove|toggle|contains)\(\s*'([^']*)'`)
	startraderOtherAppRE    = regexp.MustCompile(`['"](cc|ad)-[a-z]`)
)

func TestStarTraderClassPrefixes(t *testing.T) {
	checkTokens := func(file, value string) {
		for _, token := range strings.Fields(value) {
			if strings.HasPrefix(token, "stt-") || token == "vd-space-hidden" { // vd-space-hidden: host window class, only read
				continue
			}
			t.Errorf("%s: class token %q must start with stt- (state classes are stt-is-*)", file, token)
		}
	}
	for _, name := range startraderGameFiles(t) {
		src, _ := startraderRead(t, filepath.Join(startraderModuleDir, name))
		for _, re := range []*regexp.Regexp{startraderClassAssignRE, startraderClassListRE} {
			for _, m := range re.FindAllStringSubmatch(src, -1) {
				checkTokens(name, m[1])
			}
		}
		if loc := startraderOtherAppRE.FindStringIndex(src); loc != nil {
			t.Errorf("%s:%d has a string literal that starts with cc- or ad-", name, 1+strings.Count(src[:loc[0]], "\n"))
		}
	}
}

var (
	startraderPlaceholderRE = regexp.MustCompile(`\{(\w+)\}`)
	startraderLiteralRE     = regexp.MustCompile(`'(startrader\.[A-Za-z0-9_.]+)'`)
)

func startraderPlaceholders(s string) string {
	seen := map[string]bool{}
	var list []string
	for _, m := range startraderPlaceholderRE.FindAllStringSubmatch(s, -1) {
		if !seen[m[1]] {
			seen[m[1]] = true
			list = append(list, m[1])
		}
	}
	sort.Strings(list)
	return strings.Join(list, ",")
}

func TestStarTraderLocalesStayInParity(t *testing.T) {
	enRaw, ok := startraderRead(t, "lang/startrader/en.json")
	if !ok {
		t.Log("lang/startrader/en.json does not exist yet; locale parity is not checked")
		return
	}
	var en map[string]string
	if err := json.Unmarshal([]byte(enRaw), &en); err != nil {
		t.Fatalf("parse lang/startrader/en.json: %v", err)
	}
	for key, value := range en {
		if !startraderKeyRE.MatchString(key) {
			t.Errorf("en: key %q does not match %s", key, startraderKeyRE)
		}
		if value == "" {
			t.Errorf("en: %s is empty", key)
		}
	}
	for _, code := range startraderLocales {
		raw, found := startraderRead(t, "lang/startrader/"+code+".json")
		if !found {
			t.Errorf("lang/startrader/%s.json is missing (run node scripts/startrader-i18n.mjs)", code)
			continue
		}
		var values map[string]string
		if err := json.Unmarshal([]byte(raw), &values); err != nil {
			t.Errorf("parse lang/startrader/%s.json: %v", code, err)
			continue
		}
		problems := 0
		report := func(format string, args ...any) {
			problems++
			if problems <= 10 {
				t.Errorf("%s: %s", code, fmt.Sprintf(format, args...))
			}
		}
		for key := range en {
			if _, has := values[key]; !has {
				report("missing key %s", key)
			}
		}
		for key, value := range values {
			enValue, known := en[key]
			if !known {
				report("extra key %s", key)
				continue
			}
			if !startraderKeyRE.MatchString(key) {
				report("key %q does not match the key syntax", key)
			}
			if value == "" {
				report("%s is empty", key)
			}
			if strings.ContainsRune(value, '�') {
				report("%s contains U+FFFD", key)
			}
			if startraderPlaceholders(value) != startraderPlaceholders(enValue) {
				report("%s has placeholders {%s}, en has {%s}", key, startraderPlaceholders(value), startraderPlaceholders(enValue))
			}
		}
		if problems > 10 {
			t.Errorf("%s: %d problems in total", code, problems)
		}
	}
	for _, name := range startraderGameFiles(t) {
		src, _ := startraderRead(t, filepath.Join(startraderModuleDir, name))
		for _, m := range startraderLiteralRE.FindAllStringSubmatch(src, -1) {
			if strings.HasSuffix(m[1], ".") || strings.HasSuffix(m[1], "_") {
				found := false
				for key := range en {
					if strings.HasPrefix(key, m[1]) {
						found = true
						break
					}
				}
				if !found {
					t.Errorf("%s builds text keys from the prefix %q, but en.json has no key that starts with it", name, m[1])
				}
				continue
			}
			if _, known := en[m[1]]; !known {
				t.Errorf("%s uses the text key %q that en.json does not define", name, m[1])
			}
		}
	}
}

func TestStarTraderStrudelIntegrationIsListed(t *testing.T) {
	script, ok := startraderRead(t, "../scripts/build-strudel-vendor.mjs")
	if !ok {
		t.Fatal("scripts/build-strudel-vendor.mjs is missing")
	}
	for _, path := range []string{
		"ui/js/desktop/apps/startrader/strudel-player.js",
		"ui/js/desktop/apps/startrader/music.js",
		"ui/js/desktop/apps/startrader/music-tracks.js",
		"internal/server/startrader_strudel.go",
	} {
		if !strings.Contains(script, "'"+path+"'") {
			t.Errorf("scripts/build-strudel-vendor.mjs does not list %s", path)
		}
	}
	routes, ok := startraderRead(t, "../internal/server/server_routes.go")
	if !ok {
		t.Fatal("internal/server/server_routes.go is missing")
	}
	if !strings.Contains(routes, "mux.HandleFunc(startraderStrudelPath, s.handleStarTraderStrudel)") {
		t.Error("server_routes.go does not register the StarTrader Strudel route")
	}
}
