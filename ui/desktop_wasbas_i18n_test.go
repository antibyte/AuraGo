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

	"aurago/internal/wasbas/diag"
)

// The WasBas translations (Part 0 P2-7 and section 10) live in one folder, ui/lang/wasbas, with 16 locales. English and
// German are complete. All locales share the same keys and placeholders. Diagnostics mirror the Go catalog and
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
	"wasbas.run.threads":           {"Threads: {running}/{total}", "Threads: {running}/{total}"},
	"wasbas.run.threads_stopped":   {"The program ended while {count} threads were running; they were stopped", "Das Programm endete, während {count} Threads liefen; sie wurden beendet"},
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
	"wasbas.editor.kind_class":     {"class", "Klasse"},
	"wasbas.editor.kind_interface": {"interface", "Schnittstelle"},
	"wasbas.editor.kind_enum":      {"enum", "Enum"},
	"wasbas.editor.kind_method":    {"method", "Methode"},
	"wasbas.editor.kind_property":  {"property", "Eigenschaft"},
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
	_, en := wasbasLangFile(t, "wasbas", "en")
	_, de := wasbasLangFile(t, "wasbas", "de")

	for _, locale := range wasbasLocales {
		_, values := wasbasLangFile(t, "wasbas", locale)
		if len(values) != len(en) {
			t.Errorf("%s has %d WasBas keys, want %d", locale, len(values), len(en))
		}
		for key, text := range en {
			if strings.TrimSpace(values[key]) == "" || wasbasPlaceholders(values[key]) != wasbasPlaceholders(text) {
				t.Errorf("%s: missing text or mismatched placeholders for %s", locale, key)
			}
		}
		for _, key := range []string{"wasbas.toolbar.mic_off", "wasbas.toolbar.mic_pending", "wasbas.toolbar.mic_on", "wasbas.run.mic_failed",
			"wasbas.toolbar.cam", "wasbas.toolbar.cam_off", "wasbas.toolbar.cam_pending", "wasbas.toolbar.cam_on", "wasbas.run.cam_failed",
			"wasbas.consent.mic", "wasbas.consent.cam", "wasbas.consent.send", "wasbas.consent.allow", "wasbas.consent.deny",
			"wasbas.models.ask", "wasbas.models.not_now", "wasbas.models.progress", "wasbas.models.checking", "wasbas.models.ready", "wasbas.models.working",
			"wasbas.models.failed", "wasbas.models.offline", "wasbas.models.declined"} {
			if locale != "en" && values[key] == en[key] {
				t.Errorf("%s: localize microphone access text %s", locale, key)
			}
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
	for n := 0; n <= 1000; n++ { // P4a: 1000 is "Unhandled exception" (P4a-11)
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
