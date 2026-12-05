package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The AuraSaga block of the Virtual Desktop configuration page: aura_saga.ai.{enabled, provider, model, max_calls_per_day},
// aura_saga.narrator.{enabled, cache_mb, max_daily_cloud_chars} and the sixteen-language texts in lang/config/common.

var auraSagaConfigKeys = []string{
	"title", "help", "ai_enabled", "ai_help", "ai_provider", "ai_provider_help", "ai_provider_main", "ai_model", "ai_model_help",
	"ai_max_calls", "ai_max_calls_help", "narrator_enabled", "narrator_help", "narrator_cache", "narrator_cache_help",
	"narrator_cloud_chars", "narrator_cloud_chars_help",
}

func TestConfigAuraSagaBlockIsWired(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile(filepath.Join("cfg", "virtual_desktop.js"))
	if err != nil {
		t.Fatal(err)
	}
	src := strings.ReplaceAll(string(data), "\r\n", "\n")
	for _, marker := range []string{
		"function vdCfgAuraSaga()",
		"'aura_saga.ai.enabled'",
		`data-path="aura_saga.ai.provider" data-config-choice="providers"`,
		"cfgChoiceOptionsHTML('providers', helpTexts['aura_saga.ai.provider'] || {}, ai.provider || '')",
		`data-path="aura_saga.ai.model"`,
		`min="0" max="100000"`,
		`data-path="aura_saga.ai.max_calls_per_day"`,
		"'aura_saga.narrator.enabled'",
		`min="0" max="5000"`,
		`data-path="aura_saga.narrator.cache_mb"`,
		`min="0" max="5000000"`,
		`data-path="aura_saga.narrator.max_daily_cloud_chars"`,
	} {
		if !strings.Contains(src, marker) {
			t.Errorf("virtual_desktop.js lacks %q", marker)
		}
	}
	story := strings.Index(src, "html += vdCfgStorymaker();")
	saga := strings.Index(src, "html += vdCfgAuraSaga();")
	if story < 0 || saga < story || !strings.HasPrefix(src[story:], "html += vdCfgStorymaker();\n    html += vdCfgAuraSaga();") {
		t.Error("vdCfgAuraSaga must be called right after vdCfgStorymaker")
	}
	for _, key := range auraSagaConfigKeys {
		if key == "ai_provider_main" {
			continue
		}
		if !strings.Contains(src, "prefix + '"+key+"'") {
			t.Errorf("virtual_desktop.js never uses config.aura_saga.%s", key)
		}
	}
	var meta map[string]map[string]any
	if err := json.Unmarshal(mustReadUIFile(t, "lang/meta.json"), &meta); err != nil {
		t.Fatal(err)
	}
	if entry := meta["help.aura_saga.ai.provider"]; entry["provider_ref"] != true || entry["empty_label_key"] != "config.aura_saga.ai_provider_main" {
		t.Fatalf("lang/meta.json help.aura_saga.ai.provider = %v", entry)
	}
	// The limits of the form are the limits of NormalizeAuraSagaConfig.
	normalize, err := os.ReadFile(filepath.Join("..", "internal", "config", "aura_saga.go"))
	if err != nil {
		t.Fatal(err)
	}
	for _, limit := range []string{"100000", "5000", "5000000"} {
		if !strings.Contains(string(normalize), limit) {
			t.Errorf("internal/config/aura_saga.go no longer mentions the limit %s the form promises", limit)
		}
	}
}

func TestConfigAuraSagaTranslations(t *testing.T) {
	t.Parallel()
	english := storymakerLocale(t, "config/common", "en")
	for _, lang := range storymakerLanguages {
		values := storymakerLocale(t, "config/common", lang)
		for _, key := range auraSagaConfigKeys {
			full := "config.aura_saga." + key
			text := strings.TrimSpace(values[full])
			if text == "" || strings.ContainsRune(text, '�') {
				t.Errorf("%s: %s is missing or broken", lang, full)
			}
			if lang != "en" && values[full] == english[full] && key != "title" {
				t.Errorf("%s: %s is untranslated", lang, full)
			}
			if lang == "de" && (strings.Contains(" "+text+" ", " Sie ") || strings.Contains(" "+text+" ", " Ihre ") || strings.Contains(" "+text+" ", " Ihnen ")) {
				t.Errorf("de: %s uses formal address", full)
			}
		}
	}
}
