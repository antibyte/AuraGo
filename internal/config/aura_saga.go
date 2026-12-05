package config

import (
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"
)

// AuraSagaConfig configures the AI storyteller and the narrator of the AuraSaga desktop app.
// The loader sets the defaults before the YAML is read, so an explicit 0 is a real 0.
type AuraSagaConfig struct {
	AI       AuraSagaAIConfig       `yaml:"ai" json:"ai"`
	Narrator AuraSagaNarratorConfig `yaml:"narrator" json:"narrator"`
}

// AuraSagaAIConfig is the model slot of the three AI endpoints. An empty Provider means AuraGo's
// main model; MaxCallsPerDay 0 switches the AI off.
type AuraSagaAIConfig struct {
	Enabled        bool   `yaml:"enabled" json:"enabled"`
	Provider       string `yaml:"provider" json:"provider"`
	Model          string `yaml:"model" json:"model"`
	MaxCallsPerDay int    `yaml:"max_calls_per_day" json:"max_calls_per_day"`
}

// AuraSagaNarratorConfig bounds the narration: the disk cache and the characters sent to cloud voices.
type AuraSagaNarratorConfig struct {
	Enabled            bool `yaml:"enabled" json:"enabled"`
	CacheMB            int  `yaml:"cache_mb" json:"cache_mb"`
	MaxDailyCloudChars int  `yaml:"max_daily_cloud_chars" json:"max_daily_cloud_chars"`
}

const (
	auraSagaDefaultMaxCallsPerDay     = 400
	auraSagaDefaultCacheMB            = 200
	auraSagaDefaultMaxDailyCloudChars = 60000

	auraSagaMaxCallsPerDay     = 100000
	auraSagaMaxCacheMB         = 5000
	auraSagaMaxDailyCloudChars = 5000000
	auraSagaMaxNameRunes       = 200
)

// NormalizeAuraSagaConfig trims provider and model and rejects an over-long name (more than 200
// runes), a control character, and a number outside its range: ai.max_calls_per_day 0 to 100000,
// narrator.cache_mb 0 to 5000, narrator.max_daily_cloud_chars 0 to 5000000. Nothing is clamped
// and no zero is replaced by a default.
func NormalizeAuraSagaConfig(c *AuraSagaConfig) error {
	c.AI.Provider = strings.TrimSpace(c.AI.Provider)
	c.AI.Model = strings.TrimSpace(c.AI.Model)
	if err := checkAuraSagaName("ai.provider", c.AI.Provider); err != nil {
		return err
	}
	if err := checkAuraSagaName("ai.model", c.AI.Model); err != nil {
		return err
	}
	if c.AI.MaxCallsPerDay < 0 || c.AI.MaxCallsPerDay > auraSagaMaxCallsPerDay {
		return fmt.Errorf("aura_saga: ai.max_calls_per_day must be 0–%d", auraSagaMaxCallsPerDay)
	}
	if c.Narrator.CacheMB < 0 || c.Narrator.CacheMB > auraSagaMaxCacheMB {
		return fmt.Errorf("aura_saga: narrator.cache_mb must be 0–%d", auraSagaMaxCacheMB)
	}
	if c.Narrator.MaxDailyCloudChars < 0 || c.Narrator.MaxDailyCloudChars > auraSagaMaxDailyCloudChars {
		return fmt.Errorf("aura_saga: narrator.max_daily_cloud_chars must be 0–%d", auraSagaMaxDailyCloudChars)
	}
	return nil
}

func checkAuraSagaName(key, v string) error {
	if utf8.RuneCountInString(v) > auraSagaMaxNameRunes {
		return fmt.Errorf("aura_saga: %s must be at most %d characters", key, auraSagaMaxNameRunes)
	}
	if strings.IndexFunc(v, unicode.IsControl) >= 0 {
		return fmt.Errorf("aura_saga: %s must not contain control characters", key)
	}
	return nil
}

// SaveAuraSagaAIModel changes only aura_saga.ai.provider and aura_saga.ai.model in the existing YAML
// file, in one write. Empty values select the main route.
func SaveAuraSagaAIModel(path, provider, model string) error {
	return saveConfigScalars(path, []configScalar{
		{field: []string{"aura_saga", "ai", "provider"}, value: provider},
		{field: []string{"aura_saga", "ai", "model"}, value: model},
	})
}
