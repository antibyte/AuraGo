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
)

// i18nSafeHTMLPattern matches HTML elements that already use data-i18n attribute
// and therefore do not contain hardcoded user-visible text.
var i18nSafeHTMLPattern = regexp.MustCompile(`data-i18n\s*=`)

// highConfidenceHardcodedJS lists patterns that, when found in JS files, almost
// always represent hardcoded user-visible strings without proper i18n fallback.
var highConfidenceHardcodedJS = []struct {
	desc    string
	pattern *regexp.Regexp
}{
	// Toast/showMessage calls with hardcoded first string arg (not from t())
	{"toast_hardcoded", regexp.MustCompile(`showToast\(\s*'[^']+'\s*,`)},
	{"toast_dblquote", regexp.MustCompile(`showToast\(\s*"[^"]+"\s*,`)},
	{"alert_hardcoded", regexp.MustCompile(`alert\(\s*'[^']+'\s*\)`)},
	{"alert_dblquote", regexp.MustCompile(`alert\(\s*"[^"]+"\s*\)`)},
	{"confirm_hardcoded", regexp.MustCompile(`confirm\(\s*'[^']+'\s*\)`)},
	{"confirm_dblquote", regexp.MustCompile(`confirm\(\s*"[^"]+"\s*\)`)},
}

// isJSLineSafeForI18nCheck returns true if the line contains technical JS patterns
// that are not user-visible strings (CSS classes, API checks, etc.).
func isJSLineSafeForI18nCheck(line string) bool {
	// Skip lines that are clearly technical
	if strings.Contains(line, "classList.add") ||
		strings.Contains(line, "classList.remove") ||
		strings.Contains(line, "classList.toggle") ||
		strings.Contains(line, ".className") ||
		strings.Contains(line, "data.status") ||
		strings.Contains(line, "resp.ok") ||
		strings.Contains(line, ".dataset.") ||
		strings.Contains(line, "element.id") {
		return true
	}
	// Skip if it's just checking equality to a string
	if strings.Contains(line, "==='ok'") ||
		strings.Contains(line, "!=='ok'") ||
		strings.Contains(line, "==='error'") ||
		strings.Contains(line, "!=='error'") {
		return true
	}
	return false
}

// TestFrontend_JS_HardcodedUIToasts scans .js files in ui/js/ for high-confidence
// hardcoded user-visible strings in toast/alert/confirm calls.
// This test focuses on the most likely real problems while minimizing false positives.
func TestFrontend_JS_HardcodedUIToasts(t *testing.T) {
	t.Parallel()

	jsDir := filepath.Join("js")
	entries, err := os.ReadDir(jsDir)
	if err != nil {
		t.Skipf("ui/js/ directory not found, skipping test: %v", err)
	}

	var failures []string
	checkedFiles := 0

	// Skip directories that are known to have many technical strings
	skipDirs := map[string]bool{
		"vendor":     true,
		"codemirror": true,
		"monaco":     true,
	}

	var scanFile func(path string) error
	scanFile = func(path string) error {
		info, err := os.Stat(path)
		if err != nil {
			return err
		}

		if info.IsDir() {
			entries, err := os.ReadDir(path)
			if err != nil {
				return err
			}
			for _, e := range entries {
				if skipDirs[e.Name()] {
					continue
				}
				if err := scanFile(filepath.Join(path, e.Name())); err != nil {
					// skip errors for individual files
				}
			}
			return nil
		}

		if !strings.HasSuffix(path, ".js") {
			return nil
		}

		content, err := os.ReadFile(path)
		if err != nil {
			return err
		}

		checkedFiles++
		lines := strings.Split(string(content), "\n")
		for lineNum, line := range lines {
			if isJSLineSafeForI18nCheck(line) {
				continue
			}

			for _, check := range highConfidenceHardcodedJS {
				if check.pattern.MatchString(line) {
					relPath := filepath.ToSlash(path)
					failures = append(failures, fmt.Sprintf("%s:%d: %s (line: %s)", relPath, lineNum+1, check.desc, strings.TrimSpace(line)))
				}
			}
		}
		return nil
	}

	for _, e := range entries {
		if skipDirs[e.Name()] {
			continue
		}
		scanFile(filepath.Join(jsDir, e.Name()))
	}

	if len(failures) > 0 {
		t.Errorf("Found %d high-confidence hardcoded UI strings in %d JS files:\n%s", len(failures), checkedFiles, strings.Join(failures, "\n"))
	}
}

// TestFrontend_JS_NoLiteralTranslationFallbacks ensures frontend UI text comes
// from translation bundles instead of literal fallback strings in code.
func TestFrontend_JS_NoLiteralTranslationFallbacks(t *testing.T) {
	t.Parallel()

	checks := []struct {
		desc    string
		pattern *regexp.Regexp
	}{
		{
			desc:    "literal fallback argument in translation call",
			pattern: regexp.MustCompile(`\b(?:t|dt|desktopT|desktopText|configText)\(\s*(?:'[^']+'|"[^"]+")\s*,\s*(?:'[^']*'|"[^"]*")`),
		},
		{
			desc:    "literal fallback after translation call",
			pattern: regexp.MustCompile(`\b(?:t|dt|desktopT|desktopText|configText)\(\s*(?:'[^']+'|"[^"]+")\s*\)\s*\|\|\s*(?:'[^']+'|"[^"]+")`),
		},
	}
	scanRoots := []string{"js", "cfg"}
	skipDirs := map[string]bool{
		"vendor":     true,
		"codemirror": true,
		"monaco":     true,
	}
	skipFiles := map[string]bool{
		filepath.ToSlash(filepath.Join("js", "chat", "bundles", "chat-vendor.bundle.js")): true,
	}

	var failures []string
	checkedFiles := 0

	for _, root := range scanRoots {
		if _, err := os.Stat(root); err != nil {
			continue
		}

		err := filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			if d.IsDir() {
				if skipDirs[d.Name()] {
					return filepath.SkipDir
				}
				return nil
			}
			if !strings.HasSuffix(path, ".js") {
				return nil
			}
			relPath := filepath.ToSlash(path)
			if skipFiles[relPath] {
				return nil
			}

			content, err := os.ReadFile(path)
			if err != nil {
				return nil
			}

			checkedFiles++
			for lineNum, line := range strings.Split(string(content), "\n") {
				for _, check := range checks {
					if check.pattern.MatchString(line) {
						failures = append(failures, fmt.Sprintf("%s:%d: %s (line: %s)", relPath, lineNum+1, check.desc, strings.TrimSpace(line)))
					}
				}
			}
			return nil
		})
		if err != nil {
			t.Fatalf("scan %s: %v", root, err)
		}
	}

	if checkedFiles == 0 {
		t.Skip("no frontend JS files found")
	}
	if len(failures) > 0 {
		t.Errorf("Found %d literal translation fallbacks in %d JS files:\n%s", len(failures), checkedFiles, strings.Join(failures, "\n"))
	}
}

// germanUITextPatterns German UI text patterns that should have data-i18n attribute
var germanUITextPatterns = []struct {
	desc    string
	pattern *regexp.Regexp
}{
	{"german_laden", regexp.MustCompile(`(?i)>\s*Laden`)},
	{"german_speichern", regexp.MustCompile(`(?i)>\s*Speichern`)},
	{"german_abbrechen", regexp.MustCompile(`(?i)>\s*Abbrechen`)},
	{"german_schliessen", regexp.MustCompile(`(?i)>\s*Schließen`)},
	{"german_zuruecksetzen", regexp.MustCompile(`(?i)>\s*Zurücksetzen`)},
	{"german_loeschen", regexp.MustCompile(`(?i)>\s*Löschen`)},
	{"german_bearbeiten", regexp.MustCompile(`(?i)>\s*Bearbeiten`)},
	{"german_erstellen", regexp.MustCompile(`(?i)>\s*Erstellen`)},
	{"german_konfiguration", regexp.MustCompile(`(?i)>\s*Konfiguration`)},
	{"german_einstellungen", regexp.MustCompile(`(?i)>\s*Einstellungen`)},
	{"german_passwort", regexp.MustCompile(`(?i)>\s*Passwort`)},
	{"german_benutzer", regexp.MustCompile(`(?i)>\s*Benutzer`)},
	{"german_anmeldung", regexp.MustCompile(`(?i)>\s*Anmeldung`)},
	{"german_fehler", regexp.MustCompile(`(?i)>\s*Fehler`)},
	{"german_erfolg", regexp.MustCompile(`(?i)>\s*Erfolg`)},
	{"german_aktualisieren", regexp.MustCompile(`(?i)>\s*Aktualisieren`)},
	{"german_zurueck", regexp.MustCompile(`(?i)>\s*Zurück`)},
	{"german_weiter", regexp.MustCompile(`(?i)>\s*Weiter`)},
	{"german_fertig", regexp.MustCompile(`(?i)>\s*Fertig`)},
	{"german_starten", regexp.MustCompile(`(?i)>\s*Starten`)},
	{"german_stoppen", regexp.MustCompile(`(?i)>\s*Stoppen`)},
	{"german_neu", regexp.MustCompile(`(?i)>\s*Neu`)},
	{"german_konto", regexp.MustCompile(`(?i)>\s*Konto`)},
	{"german_profil", regexp.MustCompile(`(?i)>\s*Profil`)},
}

// TestFrontend_HTML_HardcodedGermanUIText scans .html files in ui/ (excluding lang/)
// for German UI text that appears in HTML without data-i18n attribute.
// German text is a strong indicator of hardcoded content since most UI
// should use i18n keys even if only English is present in the file.
func TestFrontend_HTML_HardcodedGermanUIText(t *testing.T) {
	t.Parallel()

	htmlFiles := []string{
		"index.html",
		"partials/app-header.html",
		"config.html",
		"containers.html",
		"dashboard.html",
		"cheatsheets.html",
		"invasion_control.html",
		"knowledge.html",
		"login.html",
		"media.html",
		"missions_v2.html",
		"setup.html",
		"skills.html",
		"plans.html",
		"truenas.html",
	}
	htmlFiles = append(htmlFiles, dashboardSectionPartialFiles(t)...)

	var failures []string
	checkedFiles := 0

	for _, htmlFile := range htmlFiles {
		path := htmlFile
		info, err := os.Stat(path)
		if err != nil {
			continue
		}
		if info.IsDir() {
			continue
		}

		content, err := os.ReadFile(path)
		if err != nil {
			continue
		}

		checkedFiles++
		lines := strings.Split(string(content), "\n")

		for lineNum, line := range lines {
			// Skip lines that already use data-i18n - these are properly internationalized
			if i18nSafeHTMLPattern.MatchString(line) {
				continue
			}

			for _, check := range germanUITextPatterns {
				if check.pattern.MatchString(line) {
					failures = append(failures, fmt.Sprintf("%s:%d: %s (line: %s)", path, lineNum+1, check.desc, strings.TrimSpace(line)))
				}
			}
		}
	}

	if len(failures) > 0 {
		t.Errorf("Found %d hardcoded German UI strings in %d HTML files:\n%s", len(failures), checkedFiles, strings.Join(failures, "\n"))
	}
}

func TestFrontend_HTML_NoTextFallbacksInsideDataI18n(t *testing.T) {
	t.Parallel()

	htmlFiles := []string{
		"404.html",
		"index.html",
		"partials/app-header.html",
		"config.html",
		"containers.html",
		"dashboard.html",
		"desktop.html",
		"cheatsheets.html",
		"invasion_control.html",
		"knowledge.html",
		"login.html",
		"media.html",
		"missions_v2.html",
		"setup.html",
		"skills.html",
		"plans.html",
		"truenas.html",
	}
	htmlFiles = append(htmlFiles, dashboardSectionPartialFiles(t)...)
	dataI18nElementPattern := regexp.MustCompile(`<([a-zA-Z][\w:-]*)([^>]*\sdata-i18n=(["'])[^"']+["'][^>]*)>([^<]*)</[a-zA-Z][\w:-]*>`)
	htmlTagPattern := regexp.MustCompile(`<[^>]+>`)
	alphaPattern := regexp.MustCompile(`[\p{L}\p{N}]`)
	symbolPattern := regexp.MustCompile(`[^\p{L}\p{N}\p{Zs}\t\r\n.,:;!?'"()/_|+\-=]`)

	var failures []string
	for _, htmlFile := range htmlFiles {
		content, err := os.ReadFile(htmlFile)
		if err != nil {
			continue
		}
		source := string(content)
		matches := dataI18nElementPattern.FindAllStringSubmatchIndex(source, -1)
		for _, match := range matches {
			inner := source[match[8]:match[9]]
			if htmlTagPattern.MatchString(inner) {
				continue
			}
			text := strings.TrimSpace(strings.ReplaceAll(inner, "&nbsp;", " "))
			if text == "" || !alphaPattern.MatchString(text) || symbolPattern.MatchString(text) {
				continue
			}
			line := strings.Count(source[:match[0]], "\n") + 1
			failures = append(failures, fmt.Sprintf("%s:%d contains data-i18n text fallback %q", htmlFile, line, text))
		}
	}

	if len(failures) > 0 {
		t.Fatalf("Found %d HTML data-i18n text fallbacks:\n%s", len(failures), strings.Join(failures, "\n"))
	}
}

func TestFrontend_HTML_NoAttributeFallbacksInsideDataI18n(t *testing.T) {
	t.Parallel()

	htmlFiles := []string{
		"404.html",
		"index.html",
		"partials/app-header.html",
		"config.html",
		"containers.html",
		"dashboard.html",
		"desktop.html",
		"cheatsheets.html",
		"invasion_control.html",
		"knowledge.html",
		"login.html",
		"media.html",
		"missions_v2.html",
		"setup.html",
		"skills.html",
		"plans.html",
		"truenas.html",
	}
	htmlFiles = append(htmlFiles, dashboardSectionPartialFiles(t)...)
	directAttrPairs := []struct {
		marker string
		attr   string
	}{
		{marker: "data-i18n-placeholder", attr: "placeholder"},
		{marker: "data-i18n-ph", attr: "placeholder"},
		{marker: "data-i18n-title", attr: "title"},
		{marker: "data-i18n-aria-label", attr: "aria-label"},
	}
	tagPattern := regexp.MustCompile(`<[^>]+>`)
	dataI18nAttrPattern := regexp.MustCompile(`\sdata-i18n-attr=["']([^"']+)["']`)

	var failures []string
	for _, htmlFile := range htmlFiles {
		content, err := os.ReadFile(htmlFile)
		if err != nil {
			continue
		}
		source := string(content)
		matches := tagPattern.FindAllStringIndex(source, -1)
		for _, match := range matches {
			tag := source[match[0]:match[1]]
			attrsToCheck := make(map[string]bool)
			for _, pair := range directAttrPairs {
				if strings.Contains(tag, pair.marker+"=") {
					attrsToCheck[pair.attr] = true
				}
			}
			for _, attrMatch := range dataI18nAttrPattern.FindAllStringSubmatch(tag, -1) {
				attrsToCheck[attrMatch[1]] = true
			}
			if len(attrsToCheck) == 0 {
				continue
			}
			line := strings.Count(source[:match[0]], "\n") + 1
			for attr := range attrsToCheck {
				attrValuePattern := regexp.MustCompile(`\s` + regexp.QuoteMeta(attr) + `=["']([^"']+)["']`)
				if value := attrValuePattern.FindStringSubmatch(tag); len(value) == 2 && strings.TrimSpace(value[1]) != "" {
					failures = append(failures, fmt.Sprintf("%s:%d contains data-i18n %s fallback %q", htmlFile, line, attr, value[1]))
				}
			}
		}
	}

	if len(failures) > 0 {
		t.Fatalf("Found %d HTML data-i18n attribute fallbacks:\n%s", len(failures), strings.Join(failures, "\n"))
	}
}

func TestFrontend_StaticI18nKeysExistInEnglishBundle(t *testing.T) {
	t.Parallel()

	mergedKeys := loadMergedEnglishTranslationKeys(t)
	jsKeyPattern := regexp.MustCompile(`\b(?:t|dt|desktopT|desktopText|configText)\(\s*['"]([a-zA-Z0-9_.-]+)['"]\s*(?:[,)]|$)`)
	htmlKeyPattern := regexp.MustCompile(`\bdata-i18n(?:-[a-z-]+)?=["']([a-zA-Z0-9_.-]+)["']`)
	skipDirs := map[string]bool{
		"vendor":     true,
		"codemirror": true,
		"monaco":     true,
		// AuraSaga resolves its short keys under saga.ui. and is checked by TestAuraSagaLiteralTextKeysExist.
		"aura-saga": true,
	}
	skipFiles := map[string]bool{
		filepath.ToSlash(filepath.Join("js", "chat", "bundles", "chat-vendor.bundle.js")): true,
		// Mailer mixes t(ctx,key) and t(key). Check its individual sources with their namespace rules below.
		"js/desktop/bundles/mailer.bundle.js": true,
	}
	referenced := make(map[string][]string)

	for _, root := range []string{"js", "cfg"} {
		if _, err := os.Stat(root); err != nil {
			continue
		}
		if err := filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			if d.IsDir() {
				if skipDirs[d.Name()] {
					return filepath.SkipDir
				}
				return nil
			}
			if !strings.HasSuffix(path, ".js") {
				return nil
			}
			relPath := filepath.ToSlash(path)
			if skipFiles[relPath] {
				return nil
			}
			content, err := os.ReadFile(path)
			if err != nil {
				return nil
			}
			_, hasLocalHelper := desktopLocalI18nHelpers[relPath]
			for _, match := range jsKeyPattern.FindAllStringSubmatch(string(content), -1) {
				key := match[1]
				if hasLocalHelper && !strings.Contains(key, ".") {
					// Bare keys belong to the file's local helper, resolved below.
					continue
				}
				referenced[key] = append(referenced[key], relPath)
			}
			for _, key := range localI18nHelperKeys(relPath, string(content)) {
				referenced[key] = append(referenced[key], relPath)
			}
			return nil
		}); err != nil {
			t.Fatalf("scan %s: %v", root, err)
		}
	}

	staticHTMLFiles := []string{
		"404.html",
		"index.html",
		"partials/app-header.html",
		"config.html",
		"containers.html",
		"dashboard.html",
		"desktop.html",
		"cheatsheets.html",
		"invasion_control.html",
		"knowledge.html",
		"login.html",
		"media.html",
		"missions_v2.html",
		"setup.html",
		"skills.html",
		"plans.html",
		"truenas.html",
	}
	staticHTMLFiles = append(staticHTMLFiles, dashboardSectionPartialFiles(t)...)
	for _, htmlFile := range staticHTMLFiles {
		content, err := os.ReadFile(htmlFile)
		if err != nil {
			continue
		}
		for _, match := range htmlKeyPattern.FindAllStringSubmatch(string(content), -1) {
			if strings.HasPrefix(match[0], "data-i18n-attr=") {
				continue
			}
			referenced[match[1]] = append(referenced[match[1]], htmlFile)
		}
	}

	var missing []string
	for key, files := range referenced {
		if mergedKeys[key] {
			continue
		}
		sort.Strings(files)
		missing = append(missing, fmt.Sprintf("%s (in %s)", key, strings.Join(uniqueStrings(files), ", ")))
	}
	sort.Strings(missing)
	if len(missing) > 0 {
		t.Fatalf("frontend references %d static i18n keys missing from merged en translations:\n%s", len(missing), strings.Join(missing, "\n"))
	}
}

// TestTranslations_MultimodalKeysAreTranslated verifies that specific multimodal
// related translation keys are present and translated in all language files.
func TestTranslations_MultimodalKeysAreTranslated(t *testing.T) {
	t.Parallel()

	type check struct {
		relPath string
		key     string
	}
	checks := []check{
		{relPath: filepath.Join("lang", "help"), key: "help.llm.multimodal"},
		{relPath: filepath.Join("lang", "help"), key: "help.llm.multimodal_provider_types_extra"},
		{relPath: filepath.Join("lang", "config", "misc"), key: "config.llm.multimodal_banner"},
	}

	langs := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}

	for _, c := range checks {
		enFile := filepath.Join(c.relPath, "en.json")
		en, err := readJSONFileMap(enFile)
		if err != nil {
			t.Fatalf("read %s: %v", enFile, err)
		}
		enVal, ok := en[c.key].(string)
		if !ok || enVal == "" {
			t.Fatalf("missing or non-string key %q in %s", c.key, enFile)
		}

		for _, lang := range langs {
			f := filepath.Join(c.relPath, lang+".json")
			m, err := readJSONFileMap(f)
			if err != nil {
				t.Fatalf("read %s: %v", f, err)
			}
			vAny, ok := m[c.key]
			if !ok {
				t.Fatalf("missing key %q in %s", c.key, f)
			}
			v, ok := vAny.(string)
			if !ok || v == "" {
				t.Fatalf("key %q is not a non-empty string in %s", c.key, f)
			}
			if lang != "en" && v == enVal {
				t.Fatalf("key %q in %s is identical to English; needs translation", c.key, f)
			}
		}
	}
}

func TestTranslations_WebUIReleaseFixKeysAreTranslated(t *testing.T) {
	t.Parallel()

	cases := []struct {
		relPath string
		key     string
	}{
		{relPath: filepath.Join("lang", "config", "auth"), key: "config.auth.totp_disable_confirm_title"},
		{relPath: filepath.Join("lang", "config", "chromecast"), key: "config.chromecast.delete_confirm_title"},
		{relPath: filepath.Join("lang", "config", "devices"), key: "config.devices.delete_confirm_title"},
		{relPath: filepath.Join("lang", "config", "indexing"), key: "config.indexing.remove_confirm_title"},
		{relPath: filepath.Join("lang", "config", "onedrive"), key: "config.onedrive.disconnect_confirm_title"},
		{relPath: filepath.Join("lang", "config", "remote_control"), key: "config.remote_control.error_prefix"},
		{relPath: filepath.Join("lang", "config", "tailscale"), key: "config.tailscale.tsnet_status_starting"},
		{relPath: filepath.Join("lang", "config", "tokens"), key: "config.tokens.delete_confirm_title"},
		{relPath: filepath.Join("lang", "config", "updates"), key: "config.updates.confirm_install_title"},
		{relPath: filepath.Join("lang", "config", "prompts"), key: "config.prompts.delete_confirm_title"},
		{relPath: filepath.Join("lang", "config", "prompts"), key: "config.personality.helper_required"},
		{relPath: filepath.Join("lang", "config", "prompts"), key: "config.prompts.lived_notes_title"},
		{relPath: filepath.Join("lang", "dashboard"), key: "dashboard.personality_affect_title"},
		{relPath: filepath.Join("lang", "dashboard"), key: "dashboard.personality_affect_empty"},
		{relPath: filepath.Join("lang", "dashboard"), key: "dashboard.personality_affect_cause_ops_issue_opened"},
		{relPath: filepath.Join("lang", "dashboard"), key: "dashboard.personality_affect_cause_positive_feedback"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.github.saving"},
		{relPath: filepath.Join("lang", "config", "composio"), key: "config.composio.saving"},
		{relPath: filepath.Join("lang", "config", "composio"), key: "config.composio.testing"},
		{relPath: filepath.Join("lang", "config", "misc"), key: "config.menu"},
		{relPath: filepath.Join("lang", "config", "misc"), key: "config.toggle_sidebar"},
		{relPath: filepath.Join("lang", "config", "misc"), key: "config.page_description"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.section.providers.label"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.section.logging.label"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.section.github.label"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.manifest.routing_title"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.manifest.routing_enabled_label"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.manifest.routing_specificity_mode_label"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.manifest.routing_specificity_label"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.manifest.routing_headers_label"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.manifest.routing_add_header"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.manifest.routing_remove_header"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.manifest.routing_note"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.manifest.routing_mode_off"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.manifest.routing_mode_fixed"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.manifest.routing_mode_auto"},
		{relPath: filepath.Join("lang", "config", "sections"), key: "config.manifest.routing_specificity_none"},
		{relPath: filepath.Join("lang", "config", "webhooks"), key: "config.webhooks.og_auto_json"},
		{relPath: filepath.Join("lang", "skills"), key: "skills.detail_security"},
	}
	langs := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	for _, c := range cases {
		for _, lang := range langs {
			path := filepath.Join(c.relPath, lang+".json")
			data, err := os.ReadFile(path)
			if err != nil {
				t.Fatalf("read %s: %v", path, err)
			}
			var values map[string]string
			if err := json.Unmarshal(data, &values); err != nil {
				t.Fatalf("parse %s: %v", path, err)
			}
			if strings.TrimSpace(values[c.key]) == "" {
				t.Fatalf("%s missing non-empty translation for %s", path, c.key)
			}
		}
	}
}

// TestTranslations_AllKeysPresentInAllLanguages verifies that all translation keys
// present in en.json are also present in all other language files.
func TestTranslations_AllKeysPresentInAllLanguages(t *testing.T) {
	t.Parallel()

	langs := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	langDir := filepath.Join("lang")

	// Find all subdirectories in lang/
	entries, err := os.ReadDir(langDir)
	if err != nil {
		t.Skipf("ui/lang/ directory not found, skipping test: %v", err)
	}

	// Collect all translation directories (including nested ones like config/*/)
	var transDirs []string

	var walkDir func(path string)
	walkDir = func(path string) {
		entries, err := os.ReadDir(path)
		if err != nil {
			return
		}
		for _, e := range entries {
			if !e.IsDir() {
				continue
			}
			subPath := filepath.Join(path, e.Name())
			// Check if this directory has an en.json file
			enFile := filepath.Join(subPath, "en.json")
			if _, err := os.Stat(enFile); err == nil {
				transDirs = append(transDirs, subPath)
			}
			// Recursively check subdirectories
			walkDir(subPath)
		}
	}

	// Start with top-level directories
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		dirPath := filepath.Join(langDir, e.Name())
		enFile := filepath.Join(dirPath, "en.json")
		if _, err := os.Stat(enFile); err == nil {
			transDirs = append(transDirs, dirPath)
		}
		// Also walk subdirectories
		walkDir(dirPath)
	}

	if len(transDirs) == 0 {
		t.Skip("No translation directories with en.json found")
	}

	var failures []string

	for _, transDir := range transDirs {
		relDir, _ := filepath.Rel("lang", transDir)
		if relDir == "." {
			relDir = "lang"
		}

		// Read en.json as reference
		enFile := filepath.Join(transDir, "en.json")
		enMap, err := readJSONFileMap(enFile)
		if err != nil {
			failures = append(failures, fmt.Sprintf("Failed to read %s: %v", enFile, err))
			continue
		}

		// Collect all keys from en.json (including nested ones)
		var collectKeys func(prefix string, m map[string]any, keys *[]string)
		collectKeys = func(prefix string, m map[string]any, keys *[]string) {
			for k, v := range m {
				fullKey := k
				if prefix != "" {
					fullKey = prefix + "." + k
				}
				if nested, ok := v.(map[string]any); ok {
					collectKeys(fullKey, nested, keys)
				} else {
					*keys = append(*keys, fullKey)
				}
			}
		}

		var enKeys []string
		collectKeys("", enMap, &enKeys)

		// Check each non-English language
		for _, lang := range langs {
			if lang == "en" {
				continue
			}

			langFile := filepath.Join(transDir, lang+".json")
			langMap, err := readJSONFileMap(langFile)
			if err != nil {
				failures = append(failures, fmt.Sprintf("Missing file %s: %v", langFile, err))
				continue
			}

			// Collect all keys from the language file
			var langKeys []string
			collectKeys("", langMap, &langKeys)

			// Build a set for quick lookup
			langKeySet := make(map[string]bool)
			for _, k := range langKeys {
				langKeySet[k] = true
			}

			// Find missing keys
			var missingKeys []string
			for _, key := range enKeys {
				if !langKeySet[key] {
					missingKeys = append(missingKeys, key)
				}
			}

			if len(missingKeys) > 0 {
				failures = append(failures, fmt.Sprintf("Directory %s, language %s: missing %d keys: %v", relDir, lang, len(missingKeys), missingKeys))
			}
		}
	}

	if len(failures) > 0 {
		t.Errorf("Found %d translation completeness issues:\n%s", len(failures), strings.Join(failures, "\n"))
	}
}

// TestTranslations_NoNestedStructures verifies that all translation JSON files
// contain flat string values (no nested objects) except for meta.json.
func TestTranslations_NoNestedStructures(t *testing.T) {
	t.Parallel()

	langDir := filepath.Join("lang")
	metaFile := filepath.Join(langDir, "meta.json")

	var failures []string

	var checkFile func(path string)
	checkFile = func(path string) {
		content, err := os.ReadFile(path)
		if err != nil {
			failures = append(failures, fmt.Sprintf("Failed to read %s: %v", path, err))
			return
		}

		var m map[string]any
		if err := json.Unmarshal(content, &m); err != nil {
			failures = append(failures, fmt.Sprintf("Invalid JSON in %s: %v", path, err))
			return
		}

		// Check for nested structures
		var checkNested func(prefix string, v any)
		checkNested = func(prefix string, v any) {
			switch val := v.(type) {
			case map[string]any:
				for k, nestedV := range val {
					newKey := k
					if prefix != "" {
						newKey = prefix + "." + k
					}
					if _, ok := nestedV.(map[string]any); ok {
						failures = append(failures, fmt.Sprintf("Nested structure found at %s in %s", newKey, path))
					} else {
						checkNested(newKey, nestedV)
					}
				}
			case []any:
				// Arrays are also considered nested structures
				failures = append(failures, fmt.Sprintf("Array found at %s in %s", prefix, path))
			}
		}

		checkNested("", m)
	}

	var walkDir func(path string)
	walkDir = func(path string) {
		entries, err := os.ReadDir(path)
		if err != nil {
			return
		}
		for _, e := range entries {
			fullPath := filepath.Join(path, e.Name())
			if e.IsDir() {
				walkDir(fullPath)
			} else if strings.HasSuffix(e.Name(), ".json") {
				// Skip meta.json
				absMeta, _ := filepath.Abs(metaFile)
				absPath, _ := filepath.Abs(fullPath)
				if absPath == absMeta {
					continue
				}
				checkFile(fullPath)
			}
		}
	}

	walkDir(langDir)

	if len(failures) > 0 {
		t.Errorf("Found %d files with nested structures:\n%s", len(failures), strings.Join(failures, "\n"))
	}
}

// TestTranslations_AllLanguageFilesExist verifies that all translation directories
// containing en.json also contain all 16 language files.
func TestTranslations_AllLanguageFilesExist(t *testing.T) {
	t.Parallel()

	langs := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	langDir := filepath.Join("lang")

	// Find all subdirectories in lang/
	entries, err := os.ReadDir(langDir)
	if err != nil {
		t.Skipf("ui/lang/ directory not found, skipping test: %v", err)
	}

	// Collect all translation directories (including nested ones like config/*/)
	var transDirs []string

	var walkDir func(path string)
	walkDir = func(path string) {
		entries, err := os.ReadDir(path)
		if err != nil {
			return
		}
		for _, e := range entries {
			if !e.IsDir() {
				continue
			}
			subPath := filepath.Join(path, e.Name())
			// Check if this directory has an en.json file
			enFile := filepath.Join(subPath, "en.json")
			if _, err := os.Stat(enFile); err == nil {
				transDirs = append(transDirs, subPath)
			}
			// Recursively check subdirectories
			walkDir(subPath)
		}
	}

	// Start with top-level directories
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		dirPath := filepath.Join(langDir, e.Name())
		enFile := filepath.Join(dirPath, "en.json")
		if _, err := os.Stat(enFile); err == nil {
			transDirs = append(transDirs, dirPath)
		}
		// Also walk subdirectories
		walkDir(dirPath)
	}

	if len(transDirs) == 0 {
		t.Skip("No translation directories with en.json found")
	}

	var failures []string

	for _, transDir := range transDirs {
		relDir, _ := filepath.Rel("lang", transDir)
		if relDir == "." {
			relDir = "lang"
		}

		for _, lang := range langs {
			langFile := filepath.Join(transDir, lang+".json")
			if _, err := os.Stat(langFile); os.IsNotExist(err) {
				failures = append(failures, fmt.Sprintf("Directory %s: missing file %s.json", relDir, lang))
			}
		}
	}

	if len(failures) > 0 {
		t.Errorf("Found %d missing language files:\n%s", len(failures), strings.Join(failures, "\n"))
	}
}

func TestTranslations_AllJSONFilesParse(t *testing.T) {
	t.Parallel()

	langDir := filepath.Join("lang")
	if _, err := os.Stat(langDir); err != nil {
		t.Skipf("ui/lang/ directory not found, skipping test: %v", err)
	}

	var failures []string

	var walkDir func(path string)
	walkDir = func(path string) {
		entries, err := os.ReadDir(path)
		if err != nil {
			failures = append(failures, fmt.Sprintf("Failed to read directory %s: %v", path, err))
			return
		}
		for _, e := range entries {
			fullPath := filepath.Join(path, e.Name())
			if e.IsDir() {
				walkDir(fullPath)
				continue
			}
			if !strings.HasSuffix(strings.ToLower(e.Name()), ".json") {
				continue
			}

			content, err := os.ReadFile(fullPath)
			if err != nil {
				failures = append(failures, fmt.Sprintf("Failed to read %s: %v", fullPath, err))
				continue
			}

			var parsed any
			if err := json.Unmarshal(content, &parsed); err != nil {
				failures = append(failures, fmt.Sprintf("Invalid JSON in %s: %v", fullPath, err))
			}
		}
	}

	walkDir(langDir)

	if len(failures) > 0 {
		t.Errorf("Found %d invalid translation JSON files:\n%s", len(failures), strings.Join(failures, "\n"))
	}
}

func TestSharedTranslateSupportsBracePlaceholderFormats(t *testing.T) {
	t.Parallel()

	content, err := os.ReadFile("shared.js")
	if err != nil {
		t.Fatalf("read shared.js: %v", err)
	}
	source := string(content)
	for _, marker := range []string{
		"replaceAll('{{' + a + '}}', b)",
		"replaceAll('{' + a + '}', b)",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("shared t() must support placeholder marker %s", marker)
		}
	}
}

func readJSONFileMap(path string) (map[string]any, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var m map[string]any
	if err := json.Unmarshal(b, &m); err != nil {
		return nil, err
	}
	return m, nil
}

func uniqueStrings(values []string) []string {
	if len(values) == 0 {
		return nil
	}
	out := values[:0]
	var last string
	for i, value := range values {
		if i > 0 && value == last {
			continue
		}
		out = append(out, value)
		last = value
	}
	return out
}

// localI18nHelper is a file-local translation helper that prepends a fixed
// prefix to a bare key, such as `tr = key => ctx.t('desktop.gog.' + key)`.
type localI18nHelper struct {
	name        string
	prefix      string
	skipContext bool
}

// desktopLocalI18nHelpers registers Desktop app files whose local helper the
// static i18n checks resolve: tr('title') in gog-sources.js is desktop.gog.title.
// Register every new prefix helper here so its keys stay verified. Config page
// scripts under cfg/ are scanned by the same check (path form: cfg/ruview.js).
var desktopLocalI18nHelpers = map[string]localI18nHelper{
	"js/desktop/apps/disk-management.js":                    {name: "text", prefix: "disk_management."},
	"js/desktop/apps/mailer-api.js":                         {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-icons.js":                       {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-views.js":                       {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-content.js":                     {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-queue.js":                       {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-feedback.js":                    {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-popover.js":                     {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-frame.js":                       {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-actions.js":                     {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-workflow.js":                    {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-stickers.js":                    {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-session-actions.js":             {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-compose-view.js":                {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-compose-assist.js":              {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-compose.js":                     {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-compose-draft.js":               {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-compose-scene.js":               {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-settings-accounts.js":           {name: "t", prefix: "mailer."},
	"js/desktop/apps/mailer-settings-rules.js":              {name: "t", prefix: "mailer."},
	"js/desktop/apps/mailer-settings.js":                    {name: "t", prefix: "mailer."},
	"js/desktop/apps/mailer-rail.js":                        {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-gestures.js":                    {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-list.js":                        {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-home.js":                        {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-palette.js":                     {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-inline-reply.js":                {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-reader.js":                      {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-list-special.js":                {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/mailer-reader-assist.js":               {name: "t", prefix: "mailer."},
	"js/desktop/apps/mailer-reader-files.js":                {name: "t", prefix: "mailer."},
	"js/desktop/apps/mailer-reader-parts.js":                {name: "t", prefix: "mailer."},
	"js/desktop/apps/mailer.js":                             {name: "t", prefix: "mailer.", skipContext: true},
	"js/desktop/apps/svg-magic.js":                          {name: "t", prefix: "svg_magic."},
	"js/desktop/apps/turboflash/app.js":                     {name: "t", prefix: "turboflash."},
	"js/desktop/apps/espsdr/app.js":                         {name: "t", prefix: "espsdr."},
	"js/desktop/apps/espsdr/panel.js":                       {name: "t", prefix: "espsdr."},
	"js/desktop/apps/kaggle.js":                             {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/kit.js":                         {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/kit-ui.js":                      {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/kit-hub.js":                     {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/jobs.js":                        {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/jobs-page.js":                   {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/home.js":                        {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/browse.js":                      {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/item.js":                        {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/item-frame.js":                  {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/cards.js":                       {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/competition.js":                 {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/talk.js":                        {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/submit.js":                      {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/benchmark.js":                   {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/transfers.js":                   {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/project-files.js":               {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/projects.js":                    {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/console.js":                     {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/notebook-output.js":             {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/notebook-cell.js":               {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle/notebook-page.js":               {name: "t", prefix: "kaggle."},
	"js/desktop/apps/kaggle-notebook.js":                    {name: "t", prefix: "kaggle."},
	"cfg/kaggle.js":                                         {name: "label", prefix: "config.kaggle."},
	"js/go2rtc-tuya.js":                                     {name: "translate", prefix: "common.go2rtc_tuya."},
	"js/go2rtc-source-form.js":                              {name: "t", prefix: "common.go2rtc_source."},
	"js/desktop/apps/network-cameras.js":                    {name: "text", prefix: "desktop.network_cameras.", skipContext: true},
	"js/desktop/apps/network-cameras-media.js":              {name: "text", prefix: "desktop.network_cameras.", skipContext: true},
	"js/desktop/shared/qr-dialog.js":                        {name: "tr", prefix: "desktop.qr_"},
	"js/desktop/apps/minigolf-game.js":                      {name: "tr", prefix: "minigolf."},
	"js/desktop/apps/pinball/game.js":                       {name: "tr", prefix: "pinball."},
	"js/desktop/apps/pinball/ui/views.js":                   {name: "tr", prefix: "pinball."},
	"js/desktop/apps/pinball/ui/hud.js":                     {name: "tr", prefix: "pinball."},
	"js/desktop/apps/minigolf-views.js":                     {name: "tr", prefix: "minigolf."},
	"js/desktop/apps/minigolf-hud.js":                       {name: "tr", prefix: "minigolf."},
	"js/desktop/apps/minigolf-menus.js":                     {name: "tr", prefix: "minigolf."},
	"js/desktop/apps/minigolf-scorecard.js":                 {name: "tr", prefix: "minigolf."},
	"js/desktop/apps/minigolf-tutorial.js":                  {name: "tr", prefix: "minigolf."},
	"js/desktop/apps/bookshelf.js":                          {name: "t", prefix: "bookshelf."},
	"js/desktop/apps/findit.js":                             {name: "tr", prefix: "findit."},
	"js/desktop/apps/findit-items.js":                       {name: "tr", prefix: "findit."},
	"js/desktop/apps/findit-model.js":                       {name: "t", prefix: "findit."},
	"js/desktop/apps/findit-dialogs.js":                     {name: "t", prefix: "findit."},
	"js/desktop/apps/findit-projects.js":                    {name: "tr", prefix: "findit."},
	"js/desktop/apps/findit-compare.js":                     {name: "tr", prefix: "findit."},
	"js/desktop/apps/findit-locations.js":                   {name: "tr", prefix: "findit."},
	"js/desktop/apps/findit-templates.js":                   {name: "tr", prefix: "findit."},
	"js/desktop/apps/findit-workflows.js":                   {name: "tr", prefix: "findit."},
	"js/desktop/apps/radar/radar.js":                        {name: "tr", prefix: "radar."},
	"js/desktop/apps/radar/radar-views.js":                  {name: "tr", prefix: "radar."},
	"js/desktop/apps/radar/radar-inspector.js":              {name: "tr", prefix: "radar."},
	"js/desktop/apps/radar/radar-scope.js":                  {name: "tr", prefix: "radar."},
	"js/desktop/apps/radar/radar-topology.js":               {name: "tr", prefix: "radar."},
	"js/desktop/apps/radar/radar-stage.js":                  {name: "tr", prefix: "radar."},
	"js/desktop/apps/radar/radar-deck.js":                   {name: "tr", prefix: "radar."},
	"js/desktop/apps/radar/radar-actions.js":                {name: "tr", prefix: "radar."},
	"js/desktop/apps/radar/radar-monitors.js":               {name: "tr", prefix: "radar."},
	"js/desktop/apps/radar/radar-overview.js":               {name: "tr", prefix: "radar."},
	"js/desktop/apps/radar/radar-strip.js":                  {name: "tr", prefix: "radar."},
	"js/desktop/apps/radar/radar-scope-draw.js":             {name: "tr", prefix: "radar."},
	"js/desktop/apps/radar/radar-inspector-tabs.js":         {name: "tr", prefix: "radar."},
	"js/desktop/apps/radar/radar-ui.js":                     {name: "tr", prefix: "radar."},
	"js/desktop/apps/gog-sources.js":                        {name: "tr", prefix: "desktop.gog."},
	"js/desktop/apps/layerling.js":                          {name: "t", prefix: "layerling."},
	"js/desktop/apps/meshcore-device.js":                    {name: "t", prefix: "desktop.meshcore_"},
	"js/desktop/apps/personal-radio.js":                     {name: "t", prefix: "personalRadio."},
	"js/desktop/apps/personal-radio-runtime.js":             {name: "tr", prefix: "personalRadio."},
	"js/desktop/apps/personal-radio-settings.js":            {name: "t", prefix: "personalRadio."},
	"js/desktop/apps/rtl-sdr-runtime.js":                    {name: "tr", prefix: "rtlSdr."},
	"js/desktop/apps/rtl-sdr.js":                            {name: "t", prefix: "rtlSdr."},
	"js/desktop/apps/ruview.js":                             {name: "t", prefix: "ruview."},
	"js/desktop/apps/ruview-model.js":                       {name: "t", prefix: "ruview."},
	"js/desktop/apps/ruview-store.js":                       {name: "t", prefix: "ruview."},
	"js/desktop/apps/ruview-views.js":                       {name: "t", prefix: "ruview."},
	"js/desktop/apps/docker-manager.js":                     {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-model.js":               {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-store.js":               {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-views.js":               {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-dialogs.js":             {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-stacks.js":              {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-editor.js":              {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-ops.js":                 {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-palette.js":             {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-logs.js":                {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-terminal.js":            {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-panes.js":               {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-newstack.js":            {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-shell.js":               {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-overview.js":            {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-containers.js":          {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-map.js":                 {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/docker-manager-resources.js":           {name: "t", prefix: "docker_manager."},
	"js/desktop/apps/detective.js":                          {name: "tr", prefix: "desktop.detective_"},
	"js/desktop/apps/detective-views.js":                    {name: "tr", prefix: "desktop.detective_"},
	"js/desktop/apps/chibi-sensei/chibi-sensei-core.js":     {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/chibi-sensei/chibi-sensei-api.js":      {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/chibi-sensei/chibi-sensei-mascot.js":   {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/chibi-sensei/chibi-sensei-projects.js": {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/chibi-sensei/chibi-sensei-steps.js":    {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/chibi-sensei/chibi-sensei-table.js":    {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/chibi-sensei/chibi-sensei-data.js":     {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/chibi-sensei/chibi-sensei-generate.js": {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/chibi-sensei/chibi-sensei-training.js": {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/chibi-sensei/chibi-sensei-chart.js":    {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/chibi-sensei/chibi-sensei-run.js":      {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/chibi-sensei/chibi-sensei-chat.js":     {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/chibi-sensei/chibi-sensei-test.js":     {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/chibi-sensei/chibi-sensei.js":          {name: "t", prefix: "chibi_sensei."},
	"js/desktop/apps/tubewatch.js":                          {name: "tr", prefix: "tubewatch."},
	"cfg/ruview.js":                                         {name: "tr", prefix: "ruview."},
}

// desktopDynamicI18nPrefixes registers locale key prefixes that the Desktop
// apps assemble at runtime, such as
// t('homepage_studio.sites_drift_' + drift). The static lint only ever sees
// the literal prefix, so every family needs its own "exists in every locale"
// guarantee.
var desktopDynamicI18nPrefixes = []string{
	"desktop.qr_",
	"desktop.detective_",
	"homepage_studio.sites_drift_",
	"homepage_studio.sites_origin_",
	"homepage_studio.sites_target_",
	"homepage_studio.sites_outcome_",
	"homepage_studio.sites_reason_",
	"homepage_studio.history_type_",
	"homepage_studio.history_filter_",
	"homepage_studio.annotate_error_",
	"homepage_studio.target_",
	"docker_manager.status_",
	"docker_manager.action_",
	"docker_manager.reason_",
	"docker_manager.error_",
	"docker_manager.filter_",
	"docker_manager.kind_",
	"docker_manager.color_",
	"docker_manager.col_",
	"docker_manager.host_",
	"docker_manager.protected_",
	"docker_manager.tab_",
	"docker_manager.nest_method_",
	"docker_manager.v_",
	"docker_manager.stack_status_",
	"docker_manager.stab_",
	"docker_manager.age_",
	"docker_manager.svc_state_",
	"docker_manager.svc_health_",
	"docker_manager.op_kind_",
	"docker_manager.lint_",
	"docker_manager.op_state_",
	"docker_manager.palette_",
	"docker_manager.sv_name_",
	"docker_manager.convert_",
	"docker_manager.preview_kind_",
	"docker_manager.preview_var_",
	"docker_manager.logs_state_",
	"docker_manager.logs_notice_",
	"docker_manager.term_status_",
	"homedash.error.",
	"homedash.widget.",
	"homedash.variant.",
	"homedash.cmd.",
	"homedash.bp.",
	"homedash.state.",
	"homedash.kind.",
	"homedash.source.",
	"homedash.category.",
	"homedash.option.",
	"homedash.family.",
	"homedash.device_class.",
	"homedash.action.",
	"homedash.icon.",
	"tubewatch.error.",
	"tubewatch.st_",
	"tubewatch.r_",
	"tubewatch.mode_",
	"tubewatch.len_",
	"tubewatch.model_",
	"tubewatch.no_",
}

// desktopDynamicI18nPrefixKeys returns every merged English key that belongs to
// a registered dynamic prefix family.
func desktopDynamicI18nPrefixKeys(t *testing.T) []string {
	t.Helper()

	merged := loadMergedEnglishTranslationKeys(t)
	var keys []string
	for key := range merged {
		for _, prefix := range desktopDynamicI18nPrefixes {
			if strings.HasPrefix(key, prefix) {
				keys = append(keys, key)
				break
			}
		}
	}
	sort.Strings(keys)
	return keys
}

// TestDesktopDynamicI18nPrefixKeysExistInAllLanguages guarantees that every
// dynamically built translation family is present in all sixteen locales.
func TestDesktopDynamicI18nPrefixKeysExistInAllLanguages(t *testing.T) {
	t.Parallel()

	keys := desktopDynamicI18nPrefixKeys(t)
	if len(keys) == 0 {
		t.Fatal("no dynamic translation keys found in the merged English bundle")
	}
	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		values := readMergedLangMap(t, lang)
		for _, key := range keys {
			if strings.TrimSpace(values[key]) == "" {
				t.Fatalf("%s missing dynamic translation key %s", lang, key)
			}
		}
	}
}

// localI18nHelperKeys returns the full keys a registered file passes to its
// local helper as bare literals. Dynamic arguments stay unresolved.
func localI18nHelperKeys(relPath, content string) []string {
	helper, ok := desktopLocalI18nHelpers[relPath]
	if !ok {
		return nil
	}
	contextPattern := ""
	if helper.skipContext {
		contextPattern = `[^,()]+,\s*`
	}
	pattern := regexp.MustCompile(`\b` + regexp.QuoteMeta(helper.name) + `\(\s*` + contextPattern + `['"]([a-zA-Z0-9_]+)['"]\s*[,)]`)
	var keys []string
	for _, match := range pattern.FindAllStringSubmatch(content, -1) {
		keys = append(keys, helper.prefix+match[1])
	}
	return keys
}

// cfgJSI18nKeyPattern matches static t('config.key') calls, not dynamic concatenation.
var cfgJSI18nKeyPattern = regexp.MustCompile(`\bt\(\s*['"](config\.[^'"]+)['"]\s*[,)]`)

// loadMergedEnglishTranslationKeys mirrors internal/i18n merge logic for en.json files.
func loadMergedEnglishTranslationKeys(t *testing.T) map[string]bool {
	t.Helper()

	keys := make(map[string]bool)
	langDir := filepath.Join("lang")
	if _, err := os.Stat(langDir); err != nil {
		t.Skipf("ui/lang/ directory not found, skipping test: %v", err)
	}

	var walkDir func(path string)
	walkDir = func(dirPath string) {
		entries, err := os.ReadDir(dirPath)
		if err != nil {
			return
		}
		for _, e := range entries {
			itemPath := filepath.Join(dirPath, e.Name())
			if e.IsDir() {
				walkDir(itemPath)
				continue
			}
			if e.Name() != "en.json" {
				continue
			}
			m, err := readJSONFileMap(itemPath)
			if err != nil {
				t.Fatalf("read %s: %v", itemPath, err)
			}
			for k, v := range m {
				if s, ok := v.(string); ok && strings.TrimSpace(s) != "" {
					keys[k] = true
				}
			}
		}
	}
	walkDir(langDir)
	return keys
}

// TestTranslations_SectionFilesOnlyOwnPrefixes ensures shard files do not carry
// duplicate status keys copied from unrelated config sections.
func TestTranslations_SectionFilesOnlyOwnPrefixes(t *testing.T) {
	t.Parallel()

	cases := []struct {
		relPath  string
		prefixes []string
	}{
		{relPath: filepath.Join("lang", "config", "co_agents"), prefixes: []string{"config.co_agents."}},
		{relPath: filepath.Join("lang", "config", "daemon_skills"), prefixes: []string{"config.daemon_skills.", "help.daemon_skills."}},
		{relPath: filepath.Join("lang", "homedash"), prefixes: []string{"homedash."}},
	}
	langs := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}

	for _, c := range cases {
		for _, lang := range langs {
			path := filepath.Join(c.relPath, lang+".json")
			m, err := readJSONFileMap(path)
			if err != nil {
				t.Fatalf("read %s: %v", path, err)
			}
			for key := range m {
				ok := false
				for _, prefix := range c.prefixes {
					if strings.HasPrefix(key, prefix) {
						ok = true
						break
					}
				}
				if !ok {
					t.Fatalf("%s contains stray key %q outside allowed prefixes %v", path, key, c.prefixes)
				}
			}
		}
	}
}

// TestTranslations_ConfigCfgJSKeysExist verifies config.* keys referenced in ui/cfg/*.js
// are present in the merged English translation bundle.
func TestTranslations_ConfigCfgJSKeysExist(t *testing.T) {
	t.Parallel()

	cfgDir := filepath.Join("cfg")
	entries, err := os.ReadDir(cfgDir)
	if err != nil {
		t.Skipf("ui/cfg/ directory not found, skipping test: %v", err)
	}

	mergedKeys := loadMergedEnglishTranslationKeys(t)
	referenced := make(map[string][]string)

	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".js") {
			continue
		}
		path := filepath.Join(cfgDir, e.Name())
		content, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		for _, match := range cfgJSI18nKeyPattern.FindAllStringSubmatch(string(content), -1) {
			key := match[1]
			referenced[key] = append(referenced[key], e.Name())
		}
	}

	var missing []string
	for key, files := range referenced {
		if !mergedKeys[key] {
			missing = append(missing, fmt.Sprintf("%s (in %s)", key, strings.Join(files, ", ")))
		}
	}
	sort.Strings(missing)

	if len(missing) > 0 {
		t.Fatalf("cfg/*.js references %d config.* keys missing from merged en translations:\n%s", len(missing), strings.Join(missing, "\n"))
	}
}
