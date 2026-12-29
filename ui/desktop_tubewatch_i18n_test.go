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

// TubeWatch keeps its words in the Newspaper layout: tubewatch.* keys plus desktop.app_tubewatch in every
// lang/desktop/<locale>.json. Every locale carries every key with the same {{placeholders}} and copies at most three
// English values.
func TestTubeWatchTranslations(t *testing.T) {
	t.Parallel()
	read := func(lang string) map[string]string {
		data, err := os.ReadFile(filepath.Join("lang", "desktop", lang+".json"))
		if err != nil {
			t.Fatalf("read %s: %v", lang, err)
		}
		values := map[string]string{}
		if err := json.Unmarshal(data, &values); err != nil {
			t.Fatalf("parse %s: %v", lang, err)
		}
		return values
	}
	placeholder := regexp.MustCompile(`\{\{\w+\}\}`)
	marks := func(s string) string {
		found := placeholder.FindAllString(s, -1)
		sort.Strings(found)
		return strings.Join(found, ",")
	}
	en := read("en")
	var keys []string
	for key := range en {
		if strings.HasPrefix(key, "tubewatch.") {
			keys = append(keys, key)
		}
	}
	if len(keys) < 92 {
		t.Fatalf("en has %d tubewatch.* keys, want at least 92", len(keys))
	}
	for _, requiredKey := range []string{
		"tubewatch.import_error_invalid_channel_id",
		"tubewatch.import_error_channel_limit",
		"tubewatch.import_error_store_failed",
		"tubewatch.import_error_unknown",
	} {
		if strings.TrimSpace(en[requiredKey]) == "" {
			t.Errorf("en missing %s", requiredKey)
		}
	}
	formalGerman := regexp.MustCompile(`\b(?:Sie|Ihnen|Ihr|Ihre|Ihren|Ihrer|Ihrem|Ihres)\b`)
	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		values := read(lang)
		if values["desktop.app_tubewatch"] != "TubeWatch" {
			t.Errorf("%s: desktop.app_tubewatch = %q", lang, values["desktop.app_tubewatch"])
		}
		copied := 0
		for _, key := range keys {
			value := strings.TrimSpace(values[key])
			switch {
			case value == "":
				t.Errorf("%s missing %s", lang, key)
			case marks(value) != marks(en[key]):
				t.Errorf("%s %s has placeholders %q, want %q", lang, key, marks(value), marks(en[key]))
			case lang != "en" && value == en[key]:
				copied++
			}
			if lang == "de" {
				if loc := formalGerman.FindString(value); loc != "" {
					t.Errorf("de %s uses the formal pronoun %q: %q", key, loc, value)
				}
			}
		}
		if copied > 3 {
			t.Errorf("%s copies %d English TubeWatch strings; translate them", lang, copied)
		}
	}
}
