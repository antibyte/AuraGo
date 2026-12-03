package ui

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

var chibiSenseiKeyLiteral = regexp.MustCompile(`'(chibi_sensei\.[A-Za-z0-9_.]+)'`)

func chibiSenseiAppSources(t *testing.T) map[string]string {
	t.Helper()
	entries, err := filepath.Glob(filepath.Join("js", "desktop", "apps", "chibi-sensei", "*.js"))
	if err != nil || len(entries) == 0 {
		t.Fatalf("no chibi-sensei app modules found: %v", err)
	}
	sources := map[string]string{}
	for _, path := range entries {
		sources[filepath.ToSlash(path)] = readDesktopAssetText(t, filepath.ToSlash(path))
	}
	return sources
}

// The static guard: untrusted text (rows, names, documents, server messages) never reaches innerHTML, insertAdjacentHTML or a
// template string; no dynamic code, no browser dialogs, no browser storage; every module keeps to the 1100-line budget and its
// shape; only the API module talks to the network.
func TestChibiSenseiSourcesAreSafeAndSmall(t *testing.T) {
	t.Parallel()
	forbidden := map[string]*regexp.Regexp{
		"innerHTML":          regexp.MustCompile(`\binnerHTML\b`),
		"outerHTML":          regexp.MustCompile(`\bouterHTML\b`),
		"insertAdjacentHTML": regexp.MustCompile(`\binsertAdjacentHTML\b`),
		"document.write":     regexp.MustCompile(`\bdocument\s*\.\s*write(ln)?\s*\(`),
		"eval":               regexp.MustCompile(`\beval\s*\(`),
		"new Function":       regexp.MustCompile(`\bnew\s+Function\b`),
		"alert":              regexp.MustCompile(`(^|[^.\w])(window\s*\.\s*)?alert\s*\(`),
		"confirm":            regexp.MustCompile(`(^|[^.\w])(window\s*\.\s*)?confirm\s*\(`),
		"prompt":             regexp.MustCompile(`(^|[^.\w])(window\s*\.\s*)?prompt\s*\(`),
		"template string":    regexp.MustCompile("`"),
		"localStorage":       regexp.MustCompile(`\blocalStorage\b|\bsessionStorage\b`),
		"cookie":             regexp.MustCompile(`document\s*\.\s*cookie`),
	}
	network := map[string]*regexp.Regexp{
		"fetch":       regexp.MustCompile(`\bfetch\s*\(`),
		"EventSource": regexp.MustCompile(`new\s+(window\.)?EventSource`),
	}
	sources := chibiSenseiAppSources(t)
	if len(sources) != 14 {
		t.Fatalf("found %d chibi-sensei scripts, want exactly 14", len(sources))
	}
	const apiPath = "js/desktop/apps/chibi-sensei/chibi-sensei-api.js"
	for path, source := range sources {
		code := storymakerCode(source)
		for label, pattern := range forbidden {
			if pattern.MatchString(code) {
				t.Errorf("%s uses %s", path, label)
			}
		}
		for label, pattern := range network {
			if path != apiPath && pattern.MatchString(code) {
				t.Errorf("%s uses %s: only chibi-sensei-api.js may touch the network", path, label)
			}
		}
		if lines := strings.Count(source, "\n"); lines >= 1100 {
			t.Errorf("%s has %d lines, the desktop budget is 1100", path, lines)
		}
		if !strings.Contains(source, "'use strict'") || !strings.HasPrefix(source, "//") {
			t.Errorf("%s must start with a purpose comment and run in strict mode", path)
		}
		if !strings.Contains(source, "ChibiSenseiParts") && !strings.Contains(source, "ChibiSenseiApp") {
			t.Errorf("%s is not part of the ChibiSenseiParts namespace", path)
		}
	}
}

// Nothing loads from the Internet, no script or stylesheet names an external host, the SVG namespace is the only URL, and the app
// keeps off the class names that cookie-banner and ad filters hide.
func TestChibiSenseiAppLoadsNothingExternalAndAvoidsFilteredClasses(t *testing.T) {
	t.Parallel()
	external := regexp.MustCompile(`(?i)https?://[a-z0-9.-]+\.[a-z]{2,}`)
	filtered := regexp.MustCompile(`(?i)^\.?(cc-|cookie|consent|gdpr|adsbox|ad-banner|banner-ad|sponsor)`)
	allowed := []string{"http://www.w3.org/2000/svg"}
	files := map[string]string{"css/desktop-app-chibi-sensei.css": readDesktopAssetText(t, "css/desktop-app-chibi-sensei.css")}
	for path, source := range chibiSenseiAppSources(t) {
		files[path] = source
	}
	for path, source := range files {
		text := source
		for _, ok := range allowed {
			text = strings.ReplaceAll(text, ok, "")
		}
		if match := external.FindString(text); match != "" {
			t.Errorf("%s names an external address: %s", path, match)
		}
		if strings.HasSuffix(path, ".css") {
			for _, class := range regexp.MustCompile(`\.[a-z][\w-]*`).FindAllString(storymakerCode(text), -1) {
				if filtered.MatchString(class) {
					t.Errorf("%s uses the filtered class %s", path, class)
				}
			}
			continue
		}
		for _, c := range regexp.MustCompile(`class: '([^']*)'`).FindAllStringSubmatch(text, -1) {
			for _, name := range strings.Fields(c[1]) {
				if !strings.HasPrefix(name, "csn-") {
					t.Errorf("%s uses the class %q: every class of the app starts with csn-", path, name)
				}
				if filtered.MatchString(name) {
					t.Errorf("%s uses the filtered class %q", path, name)
				}
			}
		}
	}
}

// Every key the app names exists, and so do the keys it builds from a list (error codes, check ids).
func TestChibiSenseiAppUsesOnlyKeysItHas(t *testing.T) {
	t.Parallel()
	english := storymakerLocale(t, "chibi_sensei", "en")
	used := 0
	sources := chibiSenseiAppSources(t)
	for path, source := range sources {
		for _, match := range chibiSenseiKeyLiteral.FindAllStringSubmatch(source, -1) {
			key := match[1]
			if strings.HasSuffix(key, ".") || strings.HasSuffix(key, "_") {
				continue // the prefix of a family built from a list, checked below
			}
			used++
			if _, ok := english[key]; !ok {
				t.Errorf("%s uses %s, which lang/chibi_sensei/en.json lacks", path, key)
			}
		}
	}
	if used < 200 {
		t.Fatalf("found only %d key literals in the app modules, the pattern no longer matches", used)
	}
	core := sources["js/desktop/apps/chibi-sensei/chibi-sensei-core.js"]
	families := map[string][]string{
		"chibi_sensei.error.": storymakerList(t, core, "ERROR_CODES"),
		"chibi_sensei.check.": storymakerList(t, core, "CHECK_IDS"),
	}
	for prefix, names := range families {
		if len(names) == 0 {
			t.Fatalf("no names found for %s", prefix)
		}
		for _, name := range names {
			if _, ok := english[prefix+name]; !ok {
				t.Errorf("lang/chibi_sensei/en.json lacks %s%s", prefix, name)
			}
		}
	}
	for _, key := range []string{
		"chibi_sensei.check.unknown", "chibi_sensei.error.generic", "chibi_sensei.flag.other",
		"chibi_sensei.suggest.generic", "chibi_sensei.import.issue_generic",
	} {
		if _, ok := english[key]; !ok {
			t.Errorf("lang/chibi_sensei/en.json lacks the fallback %s", key)
		}
	}
}

// The loader lists exactly the chibi-sensei scripts that exist, the core first and the composition root last.
func TestChibiSenseiLoaderListsEveryScript(t *testing.T) {
	t.Parallel()
	loader := rawDesktopAssetText(t, "js/desktop/core/module-loader.js")
	start := strings.Index(loader, "        'chibi-sensei': {")
	if start < 0 {
		t.Fatal("module-loader.js has no chibi-sensei entry")
	}
	entry := loader[start : start+strings.Index(loader[start:], "\n        },")]
	var order []string
	listed := map[string]bool{}
	for _, match := range regexp.MustCompile(`/js/desktop/apps/chibi-sensei/(chibi-sensei[\w-]*\.js)'`).FindAllStringSubmatch(entry, -1) {
		order = append(order, match[1])
		listed[match[1]] = true
	}
	onDisk, err := filepath.Glob(filepath.Join("js", "desktop", "apps", "chibi-sensei", "*.js"))
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range onDisk {
		name := filepath.Base(path)
		if !listed[name] {
			t.Errorf("%s exists but the loader does not load it", name)
		}
		delete(listed, name)
	}
	for name := range listed {
		t.Errorf("the loader lists %s, which does not exist", name)
	}
	if len(order) == 0 || order[0] != "chibi-sensei-core.js" || order[len(order)-1] != "chibi-sensei.js" {
		t.Errorf("the loader order is %v: the core must come first and chibi-sensei.js last", order)
	}
}

// The keys of the second frontend batch (guidance, wording, texts for backend changes) exist in all sixteen languages and are
// named by the app; the keys of the placeholders that were taken out are gone everywhere and nothing names them any more.
func TestChibiSenseiGuidanceBatchKeys(t *testing.T) {
	t.Parallel()
	sources := chibiSenseiAppSources(t)
	var all strings.Builder
	for _, source := range sources {
		all.WriteString(source)
	}
	code := all.String()
	added := []string{
		"preflight.kaggle_setup_title", "preflight.kaggle_setup_text", "preflight.group_open", "preflight.kaggle_timeout_block_fix",
		"training.details", "training.to_data", "later.planned", "documents.remove_title", "documents.remove_text",
		"primary.goal_missing_text", "primary.goal_missing_labels", "primary.goal_missing_model", "primary.goal_missing_several", "primary.write_message",
		"error.too_many_projects", "error.storage_failed", "runtime.failed_install_cancelled", "import.limit_reached", "job.calls_failed",
		"run.stop_unconfirmed", "run.leftover_still_running", "run.files_failed", "run.transfer_wait", "run.transfer_bytes",
		"fail.kaggle_transfer_refused", "fail.kaggle_transfer_refused_fix",
		"warning.base_eval_skipped", "warning.tuned_eval_failed", "warning.eval_loss_partial", "warning.adapter_rescue_failed", "warning.output_skipped",
		"skip.download_failed", "skip.checksum_mismatch", "skip.artifact_too_large", "skip.storage_full", "skip.manifest_invalid", "skip.gguf_invalid", "skip.unknown",
	}
	// Error codes are named in the list ERROR_CODES, not as literals.
	fromList := map[string]bool{"error.too_many_projects": true, "error.storage_failed": true}
	removed := []string{"panel.chat_later", "data.hf", "data.hf_later", "data.later_badge", "source.hf"}
	for _, lang := range storymakerLanguages {
		values := storymakerLocale(t, "chibi_sensei", lang)
		for _, key := range added {
			if strings.TrimSpace(values["chibi_sensei."+key]) == "" {
				t.Errorf("%s lacks %s", lang, key)
			}
		}
		for _, key := range removed {
			if _, ok := values["chibi_sensei."+key]; ok {
				t.Errorf("%s still has the removed key %s", lang, key)
			}
		}
	}
	for _, key := range added {
		if !fromList[key] && !strings.Contains(code, "'chibi_sensei."+key+"'") {
			t.Errorf("no module names the new key %s", key)
		}
	}
	for _, key := range removed {
		if strings.Contains(code, "'chibi_sensei."+key+"'") {
			t.Errorf("a module still names the removed key %s", key)
		}
	}
	core := sources["js/desktop/apps/chibi-sensei/chibi-sensei-core.js"]
	codes := storymakerList(t, core, "ERROR_CODES")
	for _, want := range []string{"too_many_projects", "storage_failed", "storage_full", "admin_required"} {
		found := false
		for _, have := range codes {
			found = found || have == want
		}
		if !found {
			t.Errorf("ERROR_CODES lacks %s", want)
		}
	}
	// Counted texts have a "one" form everywhere and a "few" form in Czech and Polish where the noun changes.
	for _, base := range []string{"preflight.summary_blocked", "job.calls_failed"} {
		for _, lang := range storymakerLanguages {
			if strings.TrimSpace(storymakerLocale(t, "chibi_sensei", lang)["chibi_sensei."+base+"_one"]) == "" {
				t.Errorf("%s lacks %s_one", lang, base)
			}
		}
	}
	for _, lang := range []string{"cs", "pl"} {
		if strings.TrimSpace(storymakerLocale(t, "chibi_sensei", lang)["chibi_sensei.job.calls_failed_few"]) == "" {
			t.Errorf("%s lacks job.calls_failed_few", lang)
		}
	}
}

// The blocker label reads as a requirement that is not met yet, and the count line says how many of how many are open.
func TestChibiSenseiPreflightWordingIsAboutRequirements(t *testing.T) {
	t.Parallel()
	english := storymakerLocale(t, "chibi_sensei", "en")
	german := storymakerLocale(t, "chibi_sensei", "de")
	for key, want := range map[string]string{
		"chibi_sensei.preflight.level_block":     "Not met yet",
		"chibi_sensei.preflight.summary_blocked": "Still open: {count} of {total} requirements",
	} {
		if english[key] != want {
			t.Errorf("en %s is %q, want %q", key, english[key], want)
		}
	}
	for key, want := range map[string]string{
		"chibi_sensei.preflight.level_block":     "Noch nicht erfüllt",
		"chibi_sensei.preflight.summary_blocked": "Noch offen: {count} von {total} Voraussetzungen",
	} {
		if german[key] != want {
			t.Errorf("de %s is %q, want %q", key, german[key], want)
		}
	}
	if strings.Contains(english["chibi_sensei.preflight.intro"], "Blocks the start") || strings.Contains(german["chibi_sensei.preflight.intro"], "Verhindert den Start") {
		t.Error("the intro of the preflight box still names the old label")
	}
}

// Every error code the Chibi backend sends as a literal (route errors and job errors) has a translated text: a code that
// ERROR_CODES lacks would show the generic message instead of telling the user what to do.
func TestChibiSenseiEveryBackendErrorCodeHasAText(t *testing.T) {
	t.Parallel()
	// Codes that no user ever sees, each with its reason. Keep this empty if possible.
	allowed := map[string]string{}
	routeCode := regexp.MustCompile(`writeChibiError\(\s*\w+\s*,\s*[\w.]+\s*,\s*"([a-z_]+)"`)
	jobCode := regexp.MustCompile(`JobError\{\s*Code:\s*"([a-z_]+)"`)
	found := map[string]string{}
	scan := func(pattern string, re *regexp.Regexp) {
		paths, err := filepath.Glob(pattern)
		if err != nil || len(paths) == 0 {
			t.Fatalf("no files for %s: %v", pattern, err)
		}
		for _, path := range paths {
			if strings.HasSuffix(path, "_test.go") {
				continue
			}
			raw, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			for _, match := range re.FindAllStringSubmatch(string(raw), -1) {
				found[match[1]] = filepath.ToSlash(path)
			}
		}
	}
	scan(filepath.Join("..", "internal", "server", "chibi_sensei_*.go"), routeCode)
	scan(filepath.Join("..", "internal", "server", "chibi_sensei_*.go"), jobCode)
	scan(filepath.Join("..", "internal", "chibisensei", "*.go"), jobCode)
	if len(found) < 40 {
		t.Fatalf("found only %d backend error codes, the patterns no longer match", len(found))
	}
	core := chibiSenseiAppSources(t)["js/desktop/apps/chibi-sensei/chibi-sensei-core.js"]
	known := map[string]bool{}
	for _, code := range storymakerList(t, core, "ERROR_CODES") {
		known[code] = true
	}
	for code, path := range found {
		if _, skip := allowed[code]; !known[code] && !skip {
			t.Errorf("%s sends the error code %q, which ERROR_CODES in chibi-sensei-core.js lacks", path, code)
		}
	}
}
