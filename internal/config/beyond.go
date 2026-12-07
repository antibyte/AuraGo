package config

import (
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"
)

// BeyondConfig configures the Beyond desktop app: the Stuhkreis discussion of four personas and the
// Robinson survival experiment. The loader sets the defaults before the YAML is read, so an explicit
// 0 is a real 0. An empty Provider means AuraGo's main model; MaxCallsPerDay 0 switches the AI off.
type BeyondConfig struct {
	Enabled         bool                  `yaml:"enabled" json:"enabled"`
	Provider        string                `yaml:"provider" json:"provider"`
	Model           string                `yaml:"model" json:"model"`
	MaxCallsPerDay  int                   `yaml:"max_calls_per_day" json:"max_calls_per_day"`
	MaxParallelRuns int                   `yaml:"max_parallel_runs" json:"max_parallel_runs"`
	Stuhkreis       BeyondStuhkreisConfig `yaml:"stuhkreis" json:"stuhkreis"`
	Robinson        BeyondRobinsonConfig  `yaml:"robinson" json:"robinson"`
}

// BeyondStuhkreisConfig bounds one Stuhkreis run: the number of contributions and the pause between them.
type BeyondStuhkreisConfig struct {
	MaxTurns    int `yaml:"max_turns" json:"max_turns"`
	TurnDelayMs int `yaml:"turn_delay_ms" json:"turn_delay_ms"`
}

// BeyondRobinsonConfig bounds one Robinson run: the number of steps, the number of days and the island
// seed. Seed 0 draws a new island for every run.
type BeyondRobinsonConfig struct {
	MaxSteps int    `yaml:"max_steps" json:"max_steps"`
	MaxDays  int    `yaml:"max_days" json:"max_days"`
	Seed     uint64 `yaml:"seed" json:"seed"`
}

const (
	beyondDefaultMaxCallsPerDay  = 3000
	beyondDefaultMaxParallelRuns = 2
	beyondDefaultMaxTurns        = 24
	beyondDefaultTurnDelayMs     = 1500
	beyondDefaultMaxSteps        = 2000
	beyondDefaultMaxDays         = 7

	beyondMaxCallsPerDay  = 100000
	beyondMinParallelRuns = 1
	beyondMaxParallelRuns = 4
	beyondMinMaxTurns     = 4
	beyondMaxMaxTurns     = 60
	beyondMaxTurnDelayMs  = 10000
	beyondMinMaxSteps     = 10
	beyondMaxMaxSteps     = 10000
	beyondMinMaxDays      = 1
	beyondMaxMaxDays      = 30
	beyondMaxNameRunes    = 200
)

// NormalizeBeyondConfig trims provider and model and rejects an over-long name (more than 200 runes), a
// control character, and a number outside its range: max_calls_per_day 0 to 100000, max_parallel_runs 1
// to 4, stuhkreis.max_turns 4 to 60, stuhkreis.turn_delay_ms 0 to 10000, robinson.max_steps 10 to 10000,
// robinson.max_days 1 to 30. Nothing is clamped and no zero is replaced by a default.
func NormalizeBeyondConfig(c *BeyondConfig) error {
	c.Provider = strings.TrimSpace(c.Provider)
	c.Model = strings.TrimSpace(c.Model)
	if err := checkBeyondName("provider", c.Provider); err != nil {
		return err
	}
	if err := checkBeyondName("model", c.Model); err != nil {
		return err
	}
	if c.MaxCallsPerDay < 0 || c.MaxCallsPerDay > beyondMaxCallsPerDay {
		return fmt.Errorf("beyond: max_calls_per_day must be 0–%d", beyondMaxCallsPerDay)
	}
	if c.MaxParallelRuns < beyondMinParallelRuns || c.MaxParallelRuns > beyondMaxParallelRuns {
		return fmt.Errorf("beyond: max_parallel_runs must be %d–%d", beyondMinParallelRuns, beyondMaxParallelRuns)
	}
	if c.Stuhkreis.MaxTurns < beyondMinMaxTurns || c.Stuhkreis.MaxTurns > beyondMaxMaxTurns {
		return fmt.Errorf("beyond: stuhkreis.max_turns must be %d–%d", beyondMinMaxTurns, beyondMaxMaxTurns)
	}
	if c.Stuhkreis.TurnDelayMs < 0 || c.Stuhkreis.TurnDelayMs > beyondMaxTurnDelayMs {
		return fmt.Errorf("beyond: stuhkreis.turn_delay_ms must be 0–%d", beyondMaxTurnDelayMs)
	}
	if c.Robinson.MaxSteps < beyondMinMaxSteps || c.Robinson.MaxSteps > beyondMaxMaxSteps {
		return fmt.Errorf("beyond: robinson.max_steps must be %d–%d", beyondMinMaxSteps, beyondMaxMaxSteps)
	}
	if c.Robinson.MaxDays < beyondMinMaxDays || c.Robinson.MaxDays > beyondMaxMaxDays {
		return fmt.Errorf("beyond: robinson.max_days must be %d–%d", beyondMinMaxDays, beyondMaxMaxDays)
	}
	return nil
}

func checkBeyondName(key, v string) error {
	if utf8.RuneCountInString(v) > beyondMaxNameRunes {
		return fmt.Errorf("beyond: %s must be at most %d characters", key, beyondMaxNameRunes)
	}
	if strings.IndexFunc(v, unicode.IsControl) >= 0 {
		return fmt.Errorf("beyond: %s must not contain control characters", key)
	}
	return nil
}

// SaveBeyondModel changes only beyond.provider and beyond.model in the existing YAML file, in one
// write. Empty values select the main route.
func SaveBeyondModel(path, provider, model string) error {
	return saveConfigScalars(path, []configScalar{
		{field: []string{"beyond", "provider"}, value: provider},
		{field: []string{"beyond", "model"}, value: model},
	})
}
