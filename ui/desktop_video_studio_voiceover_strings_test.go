package ui

import (
	"regexp"
	"sort"
	"strings"
	"testing"
)

// Every voiceover string the editor reads (each 'voiceover.*' literal in the Video Studio scripts that may carry it,
// plus the job label) exists in all sixteen desktop locales with the English placeholders. The plan.voice* strings are
// covered by TestDesktopVideoStudioPlanStrings, which scans the plan scripts.
func TestDesktopVideoStudioVoiceoverStrings(t *testing.T) {
	literal := regexp.MustCompile(`'(voiceover\.[A-Za-z0-9_.]*[A-Za-z0-9_])'`)
	keys := map[string]bool{"job_voiceover": true}
	for _, file := range []string{"js/desktop/apps/video-studio.js", "js/desktop/apps/video-studio-layout.js", "js/desktop/apps/video-studio-library.js", "js/desktop/apps/video-studio-jobs.js", "js/desktop/apps/video-studio-export.js", "js/desktop/apps/video-studio-plan.js", "js/desktop/apps/video-studio-plan-board.js"} {
		for _, match := range literal.FindAllStringSubmatch(readDesktopAssetText(t, file), -1) {
			keys[match[1]] = true
		}
	}
	if len(keys) < 25 {
		t.Fatalf("found only %d voiceover keys in the scripts", len(keys))
	}
	placeholder := regexp.MustCompile(`\{\{[a-z]+\}\}`)
	placeholders := func(text string) string {
		found := placeholder.FindAllString(text, -1)
		sort.Strings(found)
		return strings.Join(found, ",")
	}
	english := readDesktopLocale(t, "en")
	for _, lang := range videoStudioLocales {
		words := readDesktopLocale(t, lang)
		for key := range keys {
			full := "videoStudio." + key
			value := strings.TrimSpace(words[full])
			if value == "" {
				t.Errorf("%s lacks %s", lang, full)
				continue
			}
			if got, want := placeholders(value), placeholders(english[full]); got != want {
				t.Errorf("%s %s has placeholders %q, English has %q", lang, full, got, want)
			}
		}
	}
}
