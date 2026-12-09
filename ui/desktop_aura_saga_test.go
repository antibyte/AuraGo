package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"
)

// AuraSaga guards. The engine is a folder of classic scripts that assets/aura-saga/modules.json lists in load order;
// these tests check the module list against the folder, the DOM-free rules of the core modules (plan section 0 of
// docs/superpowers/plans/2026-12-04-aura-saga-p1-core-engine.md) and the locale folder of the test story "probe".

const (
	auraSagaModuleDir     = "js/desktop/apps/aura-saga"
	auraSagaProbeLangDir  = "3d/aura-saga/v1/probe/text"
	auraSagaCoreLineLimit = 700
	auraSagaLoaderLine    = "})(typeof window !== 'undefined' ? window : globalThis);"
)

type auraSagaModule struct {
	File string `json:"file"`
	Kind string `json:"kind"`
}

type auraSagaManifest struct {
	Version int              `json:"version"`
	Base    string           `json:"base"`
	Modules []auraSagaModule `json:"modules"`
}

type auraSagaForbiddenRule struct {
	name string
	re   *regexp.Regexp
}

// The forbidden constructs of plan section 0. Member access such as state.window.x is not the browser global, so
// window., document., eval(, import( and fetch( only count when no '.' or identifier character precedes them.
var auraSagaForbidden = []auraSagaForbiddenRule{
	{"Math.random(", regexp.MustCompile(`Math\.random\(`)},
	{"Date.now(", regexp.MustCompile(`Date\.now\(`)},
	{"setTimeout", regexp.MustCompile(`setTimeout`)},
	{"setInterval", regexp.MustCompile(`setInterval`)},
	{"requestAnimationFrame", regexp.MustCompile(`requestAnimationFrame`)},
	{"document.", regexp.MustCompile(`(?m)(^|[^.\w$])document\.`)},
	{"window.", regexp.MustCompile(`(?m)(^|[^.\w$])window\.`)},
	{"localStorage.", regexp.MustCompile(`localStorage\.`)},
	{".innerHTML", regexp.MustCompile(`\.innerHTML`)},
	{"eval(", regexp.MustCompile(`(?m)(^|[^.\w$])eval\(`)},
	{"new Function", regexp.MustCompile(`new Function`)},
	{"import(", regexp.MustCompile(`(?m)(^|[^.\w$])import\(`)},
	{"fetch(", regexp.MustCompile(`(?m)(^|[^.\w$])fetch\(`)},
	{"http://", regexp.MustCompile(`http://`)},
	{"https://", regexp.MustCompile(`https://`)},
}

var auraSagaHeaderRE = regexp.MustCompile(`^/\* AuraSaga ([a-z0-9-]+): \S.*\. DOM-free\. \*/$`)

func loadAuraSagaManifest(t *testing.T) auraSagaManifest {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("..", "assets", "aura-saga", "modules.json"))
	if err != nil {
		t.Fatalf("read assets/aura-saga/modules.json: %v", err)
	}
	var manifest auraSagaManifest
	if err := json.Unmarshal(raw, &manifest); err != nil {
		t.Fatalf("parse assets/aura-saga/modules.json: %v", err)
	}
	if len(manifest.Modules) == 0 {
		t.Fatal("assets/aura-saga/modules.json lists no modules")
	}
	return manifest
}

func TestAuraSagaModulesExist(t *testing.T) {
	manifest := loadAuraSagaManifest(t)
	if manifest.Version != 1 {
		t.Errorf("modules.json version = %d, want 1", manifest.Version)
	}
	if manifest.Base != "/"+auraSagaModuleDir+"/" {
		t.Errorf("modules.json base = %q, want %q", manifest.Base, "/"+auraSagaModuleDir+"/")
	}
	nameRE := regexp.MustCompile(`^[a-z0-9-]+\.js$`)
	listed := map[string]bool{}
	for _, m := range manifest.Modules {
		if !nameRE.MatchString(m.File) {
			t.Errorf("modules.json: bad file name %q", m.File)
		}
		if listed[m.File] {
			t.Errorf("modules.json: %s appears twice", m.File)
		}
		listed[m.File] = true
		if m.Kind != "core" && m.Kind != "dom" {
			t.Errorf("modules.json: %s has kind %q, want core or dom", m.File, m.Kind)
		}
		if _, err := os.Stat(filepath.Join(auraSagaModuleDir, m.File)); err != nil {
			t.Errorf("%s is listed in modules.json but not readable in %s: %v", m.File, auraSagaModuleDir, err)
		}
	}
	entries, err := os.ReadDir(auraSagaModuleDir)
	if err != nil {
		t.Fatalf("read %s: %v", auraSagaModuleDir, err)
	}
	var files []string
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".js") {
			files = append(files, e.Name())
		}
	}
	sort.Strings(files)
	for _, name := range files {
		if !listed[name] {
			t.Errorf("%s is in %s but not listed in assets/aura-saga/modules.json", name, auraSagaModuleDir)
		}
	}
}

func TestAuraSagaCoreModulesAreDOMFree(t *testing.T) {
	core := 0
	for _, m := range loadAuraSagaManifest(t).Modules {
		if m.Kind != "core" {
			continue
		}
		core++
		raw, err := os.ReadFile(filepath.Join(auraSagaModuleDir, m.File))
		if err != nil {
			t.Errorf("core module %s: %v", m.File, err)
			continue
		}
		src := strings.ReplaceAll(string(raw), "\r\n", "\n")
		lines := strings.Split(strings.TrimRight(src, "\n"), "\n")
		if len(lines) >= auraSagaCoreLineLimit {
			t.Errorf("core module %s has %d lines, the limit is below %d", m.File, len(lines), auraSagaCoreLineLimit)
		}
		name := strings.TrimSuffix(m.File, ".js")
		if hm := auraSagaHeaderRE.FindStringSubmatch(lines[0]); hm == nil || hm[1] != name {
			t.Errorf("core module %s must start with /* AuraSaga %s: <summary>. DOM-free. */, found %q", m.File, name, lines[0])
		}
		last := len(lines) - 1
		if strings.TrimSpace(lines[last]) != auraSagaLoaderLine {
			t.Errorf("core module %s must end with %s", m.File, auraSagaLoaderLine)
		} else {
			lines = lines[:last]
		}
		body := strings.Join(lines, "\n")
		for _, f := range auraSagaForbidden {
			if loc := f.re.FindStringIndex(body); loc != nil {
				t.Errorf("core module %s:%d contains forbidden %s", m.File, 1+strings.Count(body[:loc[1]], "\n"), f.name)
			}
		}
	}
	if core == 0 {
		t.Error("assets/aura-saga/modules.json has no core module")
	}
}

func TestAuraSagaProbeLocaleFolder(t *testing.T) {
	entries, err := os.ReadDir(auraSagaProbeLangDir)
	if err != nil {
		t.Fatalf("read %s: %v", auraSagaProbeLangDir, err)
	}
	var names []string
	for _, e := range entries {
		names = append(names, e.Name())
	}
	if len(names) != 1 || names[0] != "de.json" {
		t.Fatalf("%s must hold exactly de.json (a folder with en.json needs all 16 locales), found %v", auraSagaProbeLangDir, names)
	}
	raw, err := os.ReadFile(filepath.Join(auraSagaProbeLangDir, "de.json"))
	if err != nil {
		t.Fatalf("read %s/de.json: %v", auraSagaProbeLangDir, err)
	}
	var values map[string]any
	if err := json.Unmarshal(raw, &values); err != nil {
		t.Fatalf("%s/de.json is not a flat JSON object: %v", auraSagaProbeLangDir, err)
	}
	if len(values) == 0 {
		t.Fatalf("%s/de.json is empty", auraSagaProbeLangDir)
	}
	for key, v := range values {
		s, ok := v.(string)
		if !ok {
			t.Errorf("%s/de.json: %s is not a string", auraSagaProbeLangDir, key)
			continue
		}
		if !strings.HasPrefix(key, "saga.probe.") {
			t.Errorf("%s/de.json: key %s does not start with saga.probe.", auraSagaProbeLangDir, key)
		}
		if strings.TrimSpace(s) == "" {
			t.Errorf("%s/de.json: %s is empty", auraSagaProbeLangDir, key)
		}
	}
}

// ---- P2 guards (contract section 12.2): DOM module rules, seams and the class prefix ----------------------------------

const auraSagaDomLineLimit = 700

var auraSagaDomHeaderRE = regexp.MustCompile(`^/\* AuraSaga ([a-z0-9-]+): \S.*\. DOM\. \*/$`)

type auraSagaDomRule struct {
	name   string
	re     *regexp.Regexp
	owners []string // modules that may contain the construct; empty means nobody
}

// Forbidden in every module, core and DOM. They match the text anywhere on a line (comments included), like scanDom
// of scripts/aura-saga-test-kit.mjs.
var auraSagaDomForbidden = []auraSagaDomRule{
	{name: ".innerHTML", re: regexp.MustCompile(`\.innerHTML\b`)},
	{name: "outerHTML", re: regexp.MustCompile(`outerHTML`)},
	{name: "insertAdjacentHTML", re: regexp.MustCompile(`insertAdjacentHTML`)},
	{name: "document.write", re: regexp.MustCompile(`\bdocument\s*\.\s*write\b`)},
	{name: "eval(", re: regexp.MustCompile(`\beval\s*\(`)},
	{name: "new Function", re: regexp.MustCompile(`\bnew\s+Function\b`)},
	{name: "import(", re: regexp.MustCompile(`\bimport\s*\(`)},
	{name: "XMLHttpRequest", re: regexp.MustCompile(`XMLHttpRequest`)},
	{name: "http://", re: regexp.MustCompile(`http://`)},
	{name: "https://", re: regexp.MustCompile(`https://`)},
}

// Seams: a construct may appear only in the listed module(s).
var auraSagaDomSeams = []auraSagaDomRule{
	{name: "fetch(", re: regexp.MustCompile(`\bfetch\s*\(`), owners: []string{"net"}},
	{name: "new Image", re: regexp.MustCompile(`\bnew\s+Image\b`), owners: []string{"net"}},
	{name: "localStorage", re: regexp.MustCompile(`\blocalStorage\b`), owners: []string{"save"}},
	{name: "AudioContext", re: regexp.MustCompile(`AudioContext`), owners: []string{"audio"}},
	{name: "document.", re: regexp.MustCompile(`\bdocument\s*\.`), owners: []string{"kit"}},
	{name: "setTimeout", re: regexp.MustCompile(`\bsetTimeout\b`), owners: []string{"kit"}},
	{name: "setInterval", re: regexp.MustCompile(`\bsetInterval\b`), owners: []string{"kit"}},
	{name: "requestAnimationFrame", re: regexp.MustCompile(`\brequestAnimationFrame\b`), owners: []string{"kit"}},
	{name: "performance.now", re: regexp.MustCompile(`\bperformance\s*\.\s*now\b`), owners: []string{"kit"}},
	{name: "Date.now(", re: regexp.MustCompile(`\bDate\.now\s*\(`), owners: []string{"kit"}},
	{name: "Math.random(", re: regexp.MustCompile(`\bMath\.random\s*\(`), owners: []string{"kit"}},
	{name: "matchMedia", re: regexp.MustCompile(`\bmatchMedia\b`), owners: []string{"kit"}},
	{name: "ResizeObserver", re: regexp.MustCompile(`\bResizeObserver\b`), owners: []string{"kit"}},
	{name: "Intl.", re: regexp.MustCompile(`\bIntl\s*\.`), owners: []string{"kit"}},
}

func auraSagaDomSplitLines(src string) []string {
	src = strings.ReplaceAll(src, "\r\n", "\n")
	lines := strings.Split(src, "\n")
	if len(lines) > 0 && lines[len(lines)-1] == "" {
		lines = lines[:len(lines)-1]
	}
	return lines
}

// auraSagaDomScan returns the problems of one module file. kind "dom" adds the header, loader line and size rules;
// the forbidden constructs and the seams apply to every module.
func auraSagaDomScan(module, kind, src string) []string {
	var out []string
	lines := auraSagaDomSplitLines(src)
	if kind == "dom" {
		first := ""
		if len(lines) > 0 {
			first = strings.TrimRight(lines[0], " \t")
		}
		if hm := auraSagaDomHeaderRE.FindStringSubmatch(first); hm == nil || hm[1] != module {
			out = append(out, module+".js:1 header must be /* AuraSaga "+module+": <summary>. DOM. */")
		}
		last := len(lines) - 1
		for last > 0 && strings.TrimSpace(lines[last]) == "" {
			last--
		}
		if last < 0 || strings.TrimSpace(lines[last]) != auraSagaLoaderLine {
			out = append(out, module+".js: last line must be "+auraSagaLoaderLine)
		}
		if len(lines) >= auraSagaDomLineLimit {
			out = append(out, module+".js has "+strconv.Itoa(len(lines))+" lines, the limit is below "+strconv.Itoa(auraSagaDomLineLimit))
		}
	}
	for i, line := range lines {
		if strings.TrimSpace(line) == auraSagaLoaderLine {
			continue
		}
		at := module + ".js:" + strconv.Itoa(i+1)
		for _, f := range auraSagaDomForbidden {
			if f.re.MatchString(line) {
				out = append(out, at+" forbidden "+f.name)
			}
		}
		for _, s := range auraSagaDomSeams {
			if !s.re.MatchString(line) {
				continue
			}
			allowed := false
			for _, owner := range s.owners {
				if owner == module {
					allowed = true
				}
			}
			if !allowed {
				out = append(out, at+" "+s.name+" is only allowed in "+strings.Join(s.owners, ", "))
			}
		}
	}
	return out
}

func TestAuraSagaDomModules(t *testing.T) {
	t.Run("rules catch violations and pass clean code", func(t *testing.T) {
		clean := "/* AuraSaga demo: a demo. DOM. */\n(function (root) {\n    'use strict';\n    const k = SG.kit.el('div', 'sg-x');\n" + auraSagaLoaderLine + "\n"
		if got := auraSagaDomScan("demo", "dom", clean); len(got) != 0 {
			t.Fatalf("clean sample reported %v", got)
		}
		empty := "/* AuraSaga demo: a stub. DOM. */\n(function (root) {\n    'use strict';\n    SG.demo = {};\n" + auraSagaLoaderLine + "\n"
		if got := auraSagaDomScan("demo", "dom", empty); len(got) != 0 {
			t.Fatalf("stub sample reported %v", got)
		}
		bad := "/* AuraSaga other: wrong name. DOM. */\nx.innerHTML = 1; fetch('/a'); document.title = 1; new Image(); localStorage.a; Intl.NumberFormat; setTimeout(f, 1);\n"
		got := strings.Join(auraSagaDomScan("demo", "dom", bad), "\n")
		for _, want := range []string{"header must be", "last line must be", "forbidden .innerHTML", "fetch( is only allowed in net", "document. is only allowed in kit",
			"new Image is only allowed in net", "localStorage is only allowed in save", "Intl. is only allowed in kit", "setTimeout is only allowed in kit"} {
			if !strings.Contains(got, want) {
				t.Errorf("bad sample: missing report %q in\n%s", want, got)
			}
		}
		if got := auraSagaDomScan("net", "dom", "/* AuraSaga net: n. DOM. */\nfetch('/a'); new Image();\n"+auraSagaLoaderLine+"\n"); len(got) != 0 {
			t.Errorf("net may fetch and load images, got %v", got)
		}
		if got := auraSagaDomScan("kit", "dom", "/* AuraSaga kit: k. DOM. */\nconst a = document.body; setTimeout(f, 1); Intl.DateTimeFormat; requestAnimationFrame(f);\n"+auraSagaLoaderLine+"\n"); len(got) != 0 {
			t.Errorf("kit may use the browser globals, got %v", got)
		}
	})

	dom := 0
	for _, m := range loadAuraSagaManifest(t).Modules {
		raw, err := os.ReadFile(filepath.Join(auraSagaModuleDir, m.File))
		if err != nil {
			t.Errorf("module %s: %v", m.File, err)
			continue
		}
		if m.Kind == "dom" {
			dom++
		}
		for _, problem := range auraSagaDomScan(strings.TrimSuffix(m.File, ".js"), m.Kind, string(raw)) {
			t.Error(problem)
		}
	}
	if dom == 0 {
		t.Error("assets/aura-saga/modules.json has no dom module")
	}
}

// ---- class prefix -------------------------------------------------------------------------------------------------------

var (
	auraSagaDomElCallRE    = regexp.MustCompile("(?m)(?:\\bkit\\.el|(?:^|[^.\\w$])el)\\s*\\(")
	auraSagaDomClassListRE = regexp.MustCompile(`\bclassList\s*\.\s*(add|remove|toggle|contains|replace)\s*\(`)
	auraSagaDomClassNameRE = regexp.MustCompile(`\bclassName\s*\+?=`)
)

func auraSagaDomIsWord(c byte) bool {
	return c == '_' || c == '$' || (c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
}

// auraSagaDomSkipString returns the index after the string literal that starts at src[i] (a quote character). A template
// literal ends at its closing backtick; ${...} parts are skipped as part of it.
func auraSagaDomSkipString(src string, i int) int {
	quote := src[i]
	depth := 0
	for j := i + 1; j < len(src); j++ {
		c := src[j]
		switch {
		case c == '\\':
			j++
		case quote == '`' && c == '$' && j+1 < len(src) && src[j+1] == '{':
			depth++
			j++
		case quote == '`' && depth > 0 && c == '}':
			depth--
		case c == quote && depth == 0:
			return j + 1
		case c == '\n' && quote != '`':
			return j
		}
	}
	return len(src)
}

// auraSagaDomArgs splits the arguments of the call whose '(' is at src[open], at top-level commas.
func auraSagaDomArgs(src string, open int) []string {
	var args []string
	depth := 0
	start := open + 1
	for i := open; i < len(src); i++ {
		c := src[i]
		switch c {
		case '\'', '"', '`':
			i = auraSagaDomSkipString(src, i) - 1
		case '(', '[', '{':
			depth++
		case ')', ']', '}':
			depth--
			if depth == 0 {
				if tail := strings.TrimSpace(src[start:i]); tail != "" || len(args) > 0 {
					args = append(args, tail)
				}
				return args
			}
		case ',':
			if depth == 1 {
				args = append(args, strings.TrimSpace(src[start:i]))
				start = i + 1
			}
		}
	}
	return args
}

// auraSagaDomClassLiterals returns the string literals of an expression that can be class names: a literal counts when it
// starts the expression or follows ? : , or a ( that is not a call. Comparisons (=== 'x'), indexes and the tail of a
// concatenation (a + 'x') are skipped. A template literal counts up to its first ${.
func auraSagaDomClassLiterals(expr string) []string {
	var out []string
	for i := 0; i < len(expr); i++ {
		c := expr[i]
		if c != '\'' && c != '"' && c != '`' {
			continue
		}
		end := auraSagaDomSkipString(expr, i)
		body := expr[i+1 : max(i+1, end-1)]
		if c == '`' {
			if cut := strings.Index(body, "${"); cut >= 0 {
				body = body[:cut]
			}
		}
		p := i - 1
		for p >= 0 && (expr[p] == ' ' || expr[p] == '\t' || expr[p] == '\n') {
			p--
		}
		counts := p < 0 || expr[p] == '?' || expr[p] == ':' || expr[p] == ','
		if p >= 0 && expr[p] == '(' {
			q := p - 1
			for q >= 0 && expr[q] == ' ' {
				q--
			}
			counts = q < 0 || !auraSagaDomIsWord(expr[q])
		}
		if counts {
			out = append(out, body)
		}
		i = end - 1
	}
	return out
}

// auraSagaDomStatement returns the source text from i to the end of the statement (a ; or a newline outside brackets).
func auraSagaDomStatement(src string, i int) string {
	depth := 0
	for j := i; j < len(src); j++ {
		c := src[j]
		switch c {
		case '\'', '"', '`':
			j = auraSagaDomSkipString(src, j) - 1
		case '(', '[', '{':
			depth++
		case ')', ']', '}':
			depth--
			if depth < 0 {
				return src[i:j]
			}
		case ';', '\n':
			if depth <= 0 {
				return src[i:j]
			}
		}
	}
	return src[i:]
}

// auraSagaDomClassProblems lists every class literal in src that does not start with sg-.
func auraSagaDomClassProblems(file, src string) []string {
	src = strings.ReplaceAll(src, "\r\n", "\n")
	var out []string
	check := func(at int, expr string) {
		for _, lit := range auraSagaDomClassLiterals(expr) {
			for _, token := range strings.Fields(lit) {
				if !strings.HasPrefix(token, "sg-") {
					out = append(out, file+":"+strconv.Itoa(1+strings.Count(src[:at], "\n"))+" class "+strconv.Quote(token)+" does not start with sg-")
				}
			}
		}
	}
	for _, loc := range auraSagaDomElCallRE.FindAllStringIndex(src, -1) {
		args := auraSagaDomArgs(src, loc[1]-1)
		if len(args) >= 2 {
			check(loc[0], args[1])
		}
	}
	for _, loc := range auraSagaDomClassListRE.FindAllStringSubmatchIndex(src, -1) {
		method := src[loc[2]:loc[3]]
		args := auraSagaDomArgs(src, loc[1]-1)
		limit := len(args)
		if method == "toggle" && limit > 1 {
			limit = 1
		}
		if method == "replace" && limit > 2 {
			limit = 2
		}
		for _, arg := range args[:limit] {
			check(loc[0], arg)
		}
	}
	for _, loc := range auraSagaDomClassNameRE.FindAllStringIndex(src, -1) {
		if loc[1] < len(src) && src[loc[1]] == '=' {
			continue // className == x, a comparison
		}
		check(loc[0], auraSagaDomStatement(src, loc[1]))
	}
	return out
}

func TestAuraSagaClassPrefix(t *testing.T) {
	t.Run("finder catches bad literals and accepts the call forms", func(t *testing.T) {
		good := []string{
			"",
			"const a = kit.el('div', 'sg-app');",
			"const a = SG.kit.el(tag, 'sg-chip sg-chip--cand', label);",
			"const a = el('span', `sg-meter sg-meter--${kind}`);",
			"const a = kit.el('div', on ? 'sg-a' : 'sg-b');",
			"const a = kit.el('div', 'sg-verb--' + name);",
			"const a = kit.el('div', cls);",
			"node.classList.add('sg-a', 'sg-b');",
			"node.classList.toggle('sg-x', mode === 'beat');",
			"node.classList.toggle('sg-x', f('a', 'b'));",
			"node.classList.remove(prefix + 'x');",
			"node.className = 'sg-a ' + (on ? 'sg-b' : '');",
			"node.className += ' sg-y';",
			"if (node.className === 'beat') return;",
			"const m = kit.el('div', 'sg-m'); m.classList.contains('sg-m');",
		}
		for _, src := range good {
			if got := auraSagaDomClassProblems("good.js", src); len(got) != 0 {
				t.Errorf("good sample %q reported %v", src, got)
			}
		}
		bad := map[string]string{
			"kit.el('div', 'chip')":                       "chip",
			"SG.kit.el('div', 'sg-a b')":                  "b",
			"el('div', on ? 'sg-a' : 'plain', 'text')":    "plain",
			"el('div', `meter ${kind}`)":                  "meter",
			"node.classList.add('sg-a', 'oops')":          "oops",
			"node.classList.remove('x')":                  "x",
			"node.classList.toggle('x', true)":            "x",
			"node.classList.replace('sg-a', 'b')":         "b",
			"node.className = 'wide'":                     "wide",
			"node.className += ' narrow'":                 "narrow",
			"x.classList.contains('active')":              "active",
			"node.className = on ? 'sg-ok' : 'off';\nfoo": "off",
		}
		for src, token := range bad {
			got := strings.Join(auraSagaDomClassProblems("bad.js", src), "\n")
			if !strings.Contains(got, strconv.Quote(token)) {
				t.Errorf("bad sample %q: expected a report for %q, got %q", src, token, got)
			}
		}
	})

	for _, m := range loadAuraSagaManifest(t).Modules {
		raw, err := os.ReadFile(filepath.Join(auraSagaModuleDir, m.File))
		if err != nil {
			t.Errorf("module %s: %v", m.File, err)
			continue
		}
		for _, problem := range auraSagaDomClassProblems(m.File, string(raw)) {
			t.Error(problem)
		}
	}
}
