package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"
)

var unkernelPlaceholder = regexp.MustCompile(`\{\w+\}`)

// unkernelSameAsEnglish are the values that may read like the English one in a language: the name AuraGo and
// the loanwords "Details" and "Signal".
var unkernelSameAsEnglish = map[string]bool{"applet_title": true, "details": true, "signal": true}

func readUnkernelArea(t *testing.T, lang string) map[string]string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("lang", "unkernel", lang+".json"))
	if err != nil {
		t.Fatal(err)
	}
	var raw map[string]string
	if err := json.Unmarshal(data, &raw); err != nil {
		t.Fatalf("lang/unkernel/%s.json: %v", lang, err)
	}
	out := make(map[string]string, len(raw))
	for key, value := range raw {
		if !strings.HasPrefix(key, "unkernel.") {
			t.Errorf("lang/unkernel/%s.json: key %q lacks the prefix unkernel.", lang, key)
			continue
		}
		out[strings.TrimPrefix(key, "unkernel.")] = value
	}
	return out
}

func placeholders(s string) string {
	found := unkernelPlaceholder.FindAllString(s, -1)
	sort.Strings(found)
	return strings.Join(found, ",")
}

// The page's own words (web/src/aurago/strings.ts, patch 0005) in every language: the same keys and
// placeholders as English, a real translation each.
func TestUnkernelLocaleAreaIsComplete(t *testing.T) {
	english := readUnkernelArea(t, "en")
	if len(english) < 40 {
		t.Fatalf("the English unkernel area has only %d keys", len(english))
	}
	for _, lang := range unkernelLangs {
		if lang == "en" {
			continue
		}
		got := readUnkernelArea(t, lang)
		for key, en := range english {
			value, ok := got[key]
			if !ok || strings.TrimSpace(value) == "" {
				t.Errorf("%s: key %s is missing or empty", lang, key)
				continue
			}
			if placeholders(value) != placeholders(en) {
				t.Errorf("%s: %s has the placeholders %q, English has %q", lang, key, placeholders(value), placeholders(en))
			}
			if value == en && !unkernelSameAsEnglish[key] {
				t.Errorf("%s: %s is still the English text %q", lang, key, en)
			}
		}
		for key := range got {
			if _, ok := english[key]; !ok {
				t.Errorf("%s: key %s is not in English", lang, key)
			}
		}
	}
	for key, value := range readUnkernelArea(t, "de") {
		if strings.Contains(value, " Sie ") || strings.HasPrefix(value, "Sie ") {
			t.Errorf("de: %s addresses the user formally: %q", key, value)
		}
	}
}
