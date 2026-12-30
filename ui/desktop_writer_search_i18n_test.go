package ui

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

func TestDesktopWriterSearchI18n(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/apps/writer-panels.js")
	for _, want := range []string{
		"tr('match_count'",
		"current:matchIndex+1",
		"total:matches.length",
		"tr('close')",
	} {
		if !strings.Contains(source, want) {
			t.Fatalf("writer search i18n missing marker %q", want)
		}
	}
	for _, forbidden := range []string{
		"+ '/' + searchState.matches.length",
		`title="Esc"`,
	} {
		if strings.Contains(source, forbidden) {
			t.Fatalf("writer still hardcodes %q", forbidden)
		}
	}

	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		path := filepath.ToSlash(filepath.Join("lang", "desktop", lang+".json"))
		var values map[string]string
		if err := json.Unmarshal([]byte(rawDesktopAssetText(t, path)), &values); err != nil {
			t.Fatalf("parse %s: %v", path, err)
		}
		got := values["desktop.writer_match_count"]
		if strings.TrimSpace(got) == "" {
			t.Fatalf("%s missing non-empty desktop.writer_match_count", path)
		}
		if !strings.Contains(got, "{{current}}") || !strings.Contains(got, "{{total}}") {
			t.Fatalf("%s desktop.writer_match_count must keep {{current}} and {{total}}", path)
		}
		if lang == "de" && got == "{{current}} of {{total}}" {
			t.Fatalf("%s must not copy the English writer match-count string", path)
		}
		if strings.TrimSpace(values["desktop.close"]) == "" {
			t.Fatalf("%s missing non-empty desktop.close", path)
		}
	}
}

func TestDesktopWriterSingularWordCounts(t *testing.T) {
	t.Parallel()

	writer := readDesktopAssetText(t, "js/desktop/apps/writer.js")
	dialogs := readDesktopAssetText(t, "js/desktop/apps/writer-dialogs.js")
	for _, want := range []string{
		"mount.setAttribute('aria-label',tr('content'))",
		"translate:key=>key==='editor.documentContent'?tr('content'):undefined",
		"words===1?'word_count_one':'word_count'",
	} {
		if !strings.Contains(writer, want) {
			t.Fatalf("Writer content label or singular count missing %q", want)
		}
	}
	for _, want := range []string{
		"tr(words === 1 ? 'word' : 'words')",
		"tr(selectedWords === 1 ? 'selected_word' : 'selected_words')",
	} {
		if !strings.Contains(dialogs, want) {
			t.Fatalf("Writer dialog singular count missing %q", want)
		}
	}

	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		path := filepath.ToSlash(filepath.Join("lang", "desktop", lang+".json"))
		var values map[string]string
		if err := json.Unmarshal([]byte(rawDesktopAssetText(t, path)), &values); err != nil {
			t.Fatalf("parse %s: %v", path, err)
		}
		for _, key := range []string{"desktop.writer_content", "desktop.writer_word", "desktop.writer_selected_word", "desktop.writer_words", "desktop.writer_selected_words", "desktop.writer_word_count", "desktop.writer_word_count_one"} {
			if strings.TrimSpace(values[key]) == "" {
				t.Fatalf("%s missing non-empty %s", path, key)
			}
		}
		if !strings.Contains(values["desktop.writer_word_count_one"], "{{count}}") {
			t.Fatalf("%s desktop.writer_word_count_one must keep {{count}}", path)
		}
		if lang == "de" {
			if values["desktop.writer_content"] != "Inhalt" || values["desktop.writer_word"] != "Wort" || values["desktop.writer_word_count_one"] != "{{count}} Wort" || values["desktop.writer_word_count"] != "{{count}} Wörter" {
				t.Fatalf("German Writer singular/plural labels are inconsistent: %#v", values)
			}
		}
	}
}
