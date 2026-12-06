package config

import "path/filepath"

// FormaConfig controls the shared owner library, optional Studio, and independent
// chat, Storymaker and Game Maker grants. The provider and model default to the main route.
type FormaConfig struct {
	Enabled           bool   `yaml:"enabled" json:"enabled"`
	ReadOnly          bool   `yaml:"read_only" json:"read_only"`
	AgentRead         bool   `yaml:"agent_read" json:"agent_read"`
	AgentWrite        bool   `yaml:"agent_write" json:"agent_write"`
	GameMakerEnabled  bool   `yaml:"game_maker_enabled" json:"game_maker_enabled"`
	StorymakerEnabled bool   `yaml:"storymaker_enabled" json:"storymaker_enabled"`
	Provider          string `yaml:"provider" json:"provider"`
	Model             string `yaml:"model" json:"model"`
}

// FormaDBPath locates the private revision library independently of the Desktop workspace.
func FormaDBPath(cfg *Config) string {
	if cfg == nil || cfg.Directories.DataDir == "" {
		return ""
	}
	return filepath.Join(cfg.Directories.DataDir, "forma.db")
}
