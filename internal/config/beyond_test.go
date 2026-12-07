package config

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

func loadBeyondYAML(t *testing.T, content string) (*Config, error) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "config.yaml")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}
	return Load(path)
}

func TestBeyondDefaultsAndExplicitZero(t *testing.T) {
	want := BeyondConfig{
		Enabled:         true,
		MaxCallsPerDay:  3000,
		MaxParallelRuns: 2,
		Stuhkreis:       BeyondStuhkreisConfig{MaxTurns: 24, TurnDelayMs: 1500},
		Robinson:        BeyondRobinsonConfig{MaxSteps: 2000, MaxDays: 7},
	}
	for name, content := range map[string]string{
		"empty file":     "{}\n",
		"null section":   "beyond:\n",
		"null stuhkreis": "beyond:\n  stuhkreis:\n",
		"null robinson":  "beyond:\n  robinson:\n",
	} {
		cfg, err := loadBeyondYAML(t, content)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if cfg.Beyond != want {
			t.Fatalf("%s: beyond = %+v, want %+v", name, cfg.Beyond, want)
		}
	}
	cfg, err := loadBeyondYAML(t, "beyond:\n  enabled: false\n  max_calls_per_day: 0\n  stuhkreis:\n    turn_delay_ms: 0\n  robinson:\n    seed: 0\n")
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Beyond.Enabled || cfg.Beyond.MaxCallsPerDay != 0 || cfg.Beyond.Stuhkreis.TurnDelayMs != 0 || cfg.Beyond.Robinson.Seed != 0 {
		t.Fatalf("an explicit 0 or false was replaced: %+v", cfg.Beyond)
	}
}

func TestNormalizeBeyondConfigRefusesBadValues(t *testing.T) {
	trim := BeyondConfig{Provider: "  p1 ", Model: " m ", MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}
	if err := NormalizeBeyondConfig(&trim); err != nil || trim.Provider != "p1" || trim.Model != "m" {
		t.Errorf("trim: %+v (%v)", trim, err)
	}
	edge := BeyondConfig{
		Provider:        strings.Repeat("ä", 200),
		MaxCallsPerDay:  100000,
		MaxParallelRuns: 4,
		Stuhkreis:       BeyondStuhkreisConfig{MaxTurns: 60, TurnDelayMs: 10000},
		Robinson:        BeyondRobinsonConfig{MaxSteps: 10000, MaxDays: 30},
	}
	if err := NormalizeBeyondConfig(&edge); err != nil {
		t.Errorf("upper edge refused: %v", err)
	}
	lower := BeyondConfig{
		MaxCallsPerDay:  0,
		MaxParallelRuns: 1,
		Stuhkreis:       BeyondStuhkreisConfig{MaxTurns: 4, TurnDelayMs: 0},
		Robinson:        BeyondRobinsonConfig{MaxSteps: 10, MaxDays: 1},
	}
	if err := NormalizeBeyondConfig(&lower); err != nil {
		t.Errorf("lower edge refused: %v", err)
	}
	bad := map[string]struct {
		c   BeyondConfig
		key string
	}{
		"calls high":   {BeyondConfig{MaxCallsPerDay: 100001, MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}, "max_calls_per_day"},
		"calls low":    {BeyondConfig{MaxCallsPerDay: -1, MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}, "max_calls_per_day"},
		"runs high":    {BeyondConfig{MaxParallelRuns: 5, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}, "max_parallel_runs"},
		"runs low":     {BeyondConfig{MaxParallelRuns: 0, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}, "max_parallel_runs"},
		"turns high":   {BeyondConfig{MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 61}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}, "stuhkreis.max_turns"},
		"turns low":    {BeyondConfig{MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 3}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}, "stuhkreis.max_turns"},
		"delay high":   {BeyondConfig{MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24, TurnDelayMs: 10001}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}, "stuhkreis.turn_delay_ms"},
		"delay low":    {BeyondConfig{MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24, TurnDelayMs: -1}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}, "stuhkreis.turn_delay_ms"},
		"steps high":   {BeyondConfig{MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 10001, MaxDays: 7}}, "robinson.max_steps"},
		"steps low":    {BeyondConfig{MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 9, MaxDays: 7}}, "robinson.max_steps"},
		"days high":    {BeyondConfig{MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 31}}, "robinson.max_days"},
		"days low":     {BeyondConfig{MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 0}}, "robinson.max_days"},
		"long name":    {BeyondConfig{Model: strings.Repeat("a", 201), MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}, "model"},
		"control":      {BeyondConfig{Provider: "p\x07x", MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}, "provider"},
		"inner break":  {BeyondConfig{Model: "a\nb", MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}, "model"},
		"rune count":   {BeyondConfig{Provider: strings.Repeat("ä", 201), MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}, "provider"},
		"empty is ok":  {BeyondConfig{MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}, ""},
		"trimmed name": {BeyondConfig{Provider: "  ", MaxParallelRuns: 2, Stuhkreis: BeyondStuhkreisConfig{MaxTurns: 24}, Robinson: BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7}}, ""},
	}
	for name, tc := range bad {
		c := tc.c
		err := NormalizeBeyondConfig(&c)
		if tc.key == "" {
			if err != nil {
				t.Errorf("%s: unexpected error %v", name, err)
			}
			continue
		}
		if err == nil || !strings.Contains(err.Error(), tc.key) {
			t.Errorf("%s: error %v does not name %q", name, err, tc.key)
		}
	}
	if _, err := loadBeyondYAML(t, "beyond:\n  robinson:\n    max_days: 31\n"); err == nil {
		t.Error("Load accepted robinson.max_days 31")
	}
}

// The shipped template must describe the same defaults the loader applies.
func TestBeyondTemplateMatchesLoadDefaults(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("..", "..", "config_template.yaml"))
	if err != nil {
		t.Fatalf("read config_template.yaml: %v", err)
	}
	var doc map[string]yaml.Node
	if err := yaml.Unmarshal(data, &doc); err != nil {
		t.Fatalf("parse template: %v", err)
	}
	node, ok := doc["beyond"]
	if !ok {
		t.Fatal("config_template.yaml has no beyond: block")
	}
	raw, err := yaml.Marshal(&node)
	if err != nil {
		t.Fatal(err)
	}
	var tpl BeyondConfig
	dec := yaml.NewDecoder(bytes.NewReader(raw))
	dec.KnownFields(true)
	if err := dec.Decode(&tpl); err != nil {
		t.Fatalf("template block does not decode into BeyondConfig: %v", err)
	}
	if err := NormalizeBeyondConfig(&tpl); err != nil {
		t.Fatalf("template values rejected: %v", err)
	}
	cfg, err := loadBeyondYAML(t, "{}\n")
	if err != nil {
		t.Fatal(err)
	}
	if tpl != cfg.Beyond {
		t.Fatalf("template %+v differs from loader defaults %+v", tpl, cfg.Beyond)
	}
}

func TestSaveBeyondModelKeepsTheRestOfTheFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.yaml")
	original := "# top comment\nserver:\n  host: 127.0.0.1 # keep me\nbeyond:\n  max_calls_per_day: 7\n  provider: old\n"
	if err := os.WriteFile(path, []byte(original), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := SaveBeyondModel(path, "p1", "model-x"); err != nil {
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
	if cfg.Beyond.Provider != "p1" || cfg.Beyond.Model != "model-x" || cfg.Beyond.MaxCallsPerDay != 7 {
		t.Fatalf("after save: %+v", cfg.Beyond)
	}
	// A file without the section gets it.
	bare := filepath.Join(t.TempDir(), "bare.yaml")
	if err := os.WriteFile(bare, []byte("server:\n  host: 127.0.0.1\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := SaveBeyondModel(bare, "", "m2"); err != nil {
		t.Fatal(err)
	}
	cfg, err = Load(bare)
	if err != nil || cfg.Beyond.Model != "m2" || cfg.Beyond.Provider != "" || !cfg.Beyond.Enabled {
		t.Fatalf("bare file after save: %+v (%v)", cfg.Beyond, err)
	}
}

func TestBeyondProviderReference(t *testing.T) {
	var c Config
	c.Beyond.Provider = "p1"
	for _, ref := range c.ProviderReferences() {
		if ref.Path == "beyond.provider" && ref.Role == "beyond" && ref.ProviderID == "p1" {
			return
		}
	}
	t.Fatal("ProviderReferences lacks beyond.provider")
}
