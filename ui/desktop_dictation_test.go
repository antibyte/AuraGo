package ui

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

var dictationKeys = []string{
	"desktop.dictate_start", "desktop.dictate_stop", "desktop.dictate_listening", "desktop.dictate_transcribing",
	"desktop.dictate_busy", "desktop.dictate_denied", "desktop.dictate_failed", "desktop.dictate_no_speech",
	"desktop.dictate_not_ready",
}

// Every desktop input that hands a task to the agent or an AI carries the shared dictation button.
func TestDesktopDictationButtonWiredEverywhere(t *testing.T) {
	t.Parallel()

	files := []string{
		"core/window-shell-runtime.js",
		"apps/agent-chat.js",
		"apps/homepage-studio.js",
		"apps/openscad.js",
		"apps/code-studio/aura-composer.js",
		"apps/game-maker-studio.js",
		"apps/cyd-creator-agent.js",
		"apps/storymaker-agent.js",
		"apps/looper.js",
		"apps/virtual-computers-view.js",
		"apps/wasbas/wasbas-agent.js",
		"apps/forma-studio.js",
		"apps/video-studio-plan-board.js",
		"apps/noisemaker-create.js",
		"apps/pixel-view.js",
		"apps/homepage-studio-newpage.js",
		"apps/homepage-studio-media.js",
		"apps/sheets-panels.js",
		"apps/writer-panels.js",
		"apps/notes.js",
		"apps/easydrag-authoring.js",
		"apps/mailer-compose-assist.js",
		"apps/storymaker-music.js",
		"apps/cyd-creator-newproject.js",
		"apps/virtual-computers-workspaces.js",
		"apps/video-studio-jobs.js",
		"apps/homepage-studio-annotate.js",
	}
	for _, file := range files {
		if !strings.Contains(rawDesktopAssetText(t, "js/desktop/"+file), "AuraDictation") {
			t.Errorf("%s does not use AuraDictation", file)
		}
	}

	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		path := filepath.ToSlash(filepath.Join("lang", "desktop", lang+".json"))
		var values map[string]string
		if err := json.Unmarshal([]byte(rawDesktopAssetText(t, path)), &values); err != nil {
			t.Fatalf("parse %s: %v", path, err)
		}
		for _, key := range dictationKeys {
			if strings.TrimSpace(values[key]) == "" {
				t.Errorf("%s misses non-empty %s", path, key)
			}
		}
	}
}
