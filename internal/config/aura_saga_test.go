package config

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

func loadAuraSagaYAML(t *testing.T, content string) (*Config, error) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "config.yaml")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}
	return Load(path)
}

func TestAuraSagaDefaultsAndExplicitZero(t *testing.T) {
	want := AuraSagaConfig{
		AI:       AuraSagaAIConfig{Enabled: true, MaxCallsPerDay: 400},
		Narrator: AuraSagaNarratorConfig{Enabled: true, CacheMB: 200, MaxDailyCloudChars: 60000},
	}
	for name, content := range map[string]string{
		"empty file":   "{}\n",
		"null section": "aura_saga:\n",
		"null ai":      "aura_saga:\n  ai:\n",
	} {
		cfg, err := loadAuraSagaYAML(t, content)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if cfg.AuraSaga != want {
			t.Fatalf("%s: aura_saga = %+v, want %+v", name, cfg.AuraSaga, want)
		}
	}
	cfg, err := loadAuraSagaYAML(t, "aura_saga:\n  ai:\n    enabled: false\n    max_calls_per_day: 0\n  narrator:\n    cache_mb: 0\n    max_daily_cloud_chars: 0\n")
	if err != nil {
		t.Fatal(err)
	}
	if cfg.AuraSaga.AI.Enabled || cfg.AuraSaga.AI.MaxCallsPerDay != 0 || cfg.AuraSaga.Narrator.CacheMB != 0 || cfg.AuraSaga.Narrator.MaxDailyCloudChars != 0 {
		t.Fatalf("an explicit 0 or false was replaced: %+v", cfg.AuraSaga)
	}
}

func TestNormalizeAuraSagaConfigRefusesBadValues(t *testing.T) {
	trim := AuraSagaConfig{AI: AuraSagaAIConfig{Provider: "  p1 ", Model: " m "}}
	if err := NormalizeAuraSagaConfig(&trim); err != nil || trim.AI.Provider != "p1" || trim.AI.Model != "m" {
		t.Errorf("trim: %+v (%v)", trim.AI, err)
	}
	edge := AuraSagaConfig{
		AI:       AuraSagaAIConfig{Provider: strings.Repeat("ä", 200), MaxCallsPerDay: 100000},
		Narrator: AuraSagaNarratorConfig{CacheMB: 5000, MaxDailyCloudChars: 5000000},
	}
	if err := NormalizeAuraSagaConfig(&edge); err != nil {
		t.Errorf("upper edge refused: %v", err)
	}
	bad := map[string]struct {
		c   AuraSagaConfig
		key string
	}{
		"calls high":  {AuraSagaConfig{AI: AuraSagaAIConfig{MaxCallsPerDay: 100001}}, "ai.max_calls_per_day"},
		"calls low":   {AuraSagaConfig{AI: AuraSagaAIConfig{MaxCallsPerDay: -1}}, "ai.max_calls_per_day"},
		"cache high":  {AuraSagaConfig{Narrator: AuraSagaNarratorConfig{CacheMB: 5001}}, "narrator.cache_mb"},
		"chars high":  {AuraSagaConfig{Narrator: AuraSagaNarratorConfig{MaxDailyCloudChars: 5000001}}, "narrator.max_daily_cloud_chars"},
		"long name":   {AuraSagaConfig{AI: AuraSagaAIConfig{Model: strings.Repeat("a", 201)}}, "ai.model"},
		"control":     {AuraSagaConfig{AI: AuraSagaAIConfig{Provider: "p\x07x"}}, "ai.provider"},
		"inner break": {AuraSagaConfig{AI: AuraSagaAIConfig{Model: "a\nb"}}, "ai.model"},
	}
	for name, tc := range bad {
		c := tc.c
		err := NormalizeAuraSagaConfig(&c)
		if err == nil || !strings.Contains(err.Error(), tc.key) {
			t.Errorf("%s: error %v does not name %q", name, err, tc.key)
		}
	}
	if _, err := loadAuraSagaYAML(t, "aura_saga:\n  narrator:\n    cache_mb: 6000\n"); err == nil {
		t.Error("Load accepted narrator.cache_mb 6000")
	}
}

// The shipped template must describe the same defaults the loader applies.
func TestAuraSagaTemplateMatchesLoadDefaults(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("..", "..", "config_template.yaml"))
	if err != nil {
		t.Fatalf("read config_template.yaml: %v", err)
	}
	var doc map[string]yaml.Node
	if err := yaml.Unmarshal(data, &doc); err != nil {
		t.Fatalf("parse template: %v", err)
	}
	node, ok := doc["aura_saga"]
	if !ok {
		t.Fatal("config_template.yaml has no aura_saga: block")
	}
	raw, err := yaml.Marshal(&node)
	if err != nil {
		t.Fatal(err)
	}
	var tpl AuraSagaConfig
	dec := yaml.NewDecoder(bytes.NewReader(raw))
	dec.KnownFields(true)
	if err := dec.Decode(&tpl); err != nil {
		t.Fatalf("template block does not decode into AuraSagaConfig: %v", err)
	}
	if err := NormalizeAuraSagaConfig(&tpl); err != nil {
		t.Fatalf("template values rejected: %v", err)
	}
	cfg, err := loadAuraSagaYAML(t, "{}\n")
	if err != nil {
		t.Fatal(err)
	}
	if tpl != cfg.AuraSaga {
		t.Fatalf("template %+v differs from loader defaults %+v", tpl, cfg.AuraSaga)
	}
}

func TestSaveAuraSagaAIModelKeepsTheRestOfTheFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.yaml")
	original := "# top comment\nserver:\n  host: 127.0.0.1 # keep me\naura_saga:\n  ai:\n    max_calls_per_day: 7\n    provider: old\n"
	if err := os.WriteFile(path, []byte(original), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := SaveAuraSagaAIModel(path, "p1", "model-x"); err != nil {
		t.Fatal(err)
	}
	stored, _ := os.ReadFile(path)
	for _, want := range []string{"# top comment", "# keep me", "host: 127.0.0.1", "max_calls_per_day: 7"} {
		if !strings.Contains(string(stored), want) {
			t.Errorf("file lost %q:\n%s", want, stored)
		}
	}
	cfg, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.AuraSaga.AI.Provider != "p1" || cfg.AuraSaga.AI.Model != "model-x" || cfg.AuraSaga.AI.MaxCallsPerDay != 7 {
		t.Fatalf("after save: %+v", cfg.AuraSaga.AI)
	}
	// A file without the section gets it.
	bare := filepath.Join(t.TempDir(), "bare.yaml")
	if err := os.WriteFile(bare, []byte("server:\n  host: 127.0.0.1\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := SaveAuraSagaAIModel(bare, "", "m2"); err != nil {
		t.Fatal(err)
	}
	cfg, err = Load(bare)
	if err != nil || cfg.AuraSaga.AI.Model != "m2" || cfg.AuraSaga.AI.Provider != "" || !cfg.AuraSaga.AI.Enabled {
		t.Fatalf("bare file after save: %+v (%v)", cfg.AuraSaga.AI, err)
	}
}

func TestAuraSagaAIProviderReference(t *testing.T) {
	var c Config
	c.AuraSaga.AI.Provider = "p1"
	for _, ref := range c.ProviderReferences() {
		if ref.Path == "aura_saga.ai.provider" && ref.Role == "aura_saga_ai" && ref.ProviderID == "p1" {
			return
		}
	}
	t.Fatal("ProviderReferences lacks aura_saga.ai.provider")
}
