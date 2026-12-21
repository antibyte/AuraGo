package config

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestRadarDefaultsOnAndPreservesExplicitToggles(t *testing.T) {
	template, err := os.ReadFile(filepath.Join("..", "..", "config_template.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	if node := yamlLookup(template, "virtual_desktop", "radar", "enabled"); node == nil || node.Value != "true" {
		t.Fatal("config template must explicitly enable Radar")
	}
	if node := yamlLookup(template, "virtual_desktop", "radar", "agent_access"); node == nil || node.Value != "true" {
		t.Fatal("config template must explicitly enable Radar agent access")
	}

	for _, tc := range []struct {
		name            string
		input           string
		wantEnabled     bool
		wantAgentAccess bool
	}{
		{"template", string(template), true, true},
		{"desktop missing", "{}", true, true},
		{"radar missing", "virtual_desktop:\n  enabled: true\n", true, true},
		{"explicit enabled false", "virtual_desktop:\n  radar:\n    enabled: false\n", false, true},
		{"explicit agent false", "virtual_desktop:\n  radar:\n    agent_access: false\n", true, false},
		{"explicit both false", "virtual_desktop:\n  radar:\n    enabled: false\n    agent_access: false\n", false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "config.yaml")
			if err := os.WriteFile(path, []byte(tc.input), 0o600); err != nil {
				t.Fatal(err)
			}
			cfg, err := Load(path)
			if err != nil {
				t.Fatal(err)
			}
			if cfg.VirtualDesktop.Radar.Enabled != tc.wantEnabled {
				t.Fatalf("Radar.Enabled = %v, want %v", cfg.VirtualDesktop.Radar.Enabled, tc.wantEnabled)
			}
			if cfg.VirtualDesktop.Radar.AgentAccess != tc.wantAgentAccess {
				t.Fatalf("Radar.AgentAccess = %v, want %v", cfg.VirtualDesktop.Radar.AgentAccess, tc.wantAgentAccess)
			}
			for _, enabled := range []bool{false, true} {
				for _, agentAccess := range []bool{false, true} {
					cfg.VirtualDesktop.Radar.Enabled = enabled
					cfg.VirtualDesktop.Radar.AgentAccess = agentAccess
					if err := cfg.Save(path); err != nil {
						t.Fatal(err)
					}
					reloaded, err := Load(path)
					if err != nil {
						t.Fatal(err)
					}
					if reloaded.VirtualDesktop.Radar.Enabled != enabled || reloaded.VirtualDesktop.Radar.AgentAccess != agentAccess {
						t.Fatalf("round-trip got (%v, %v), want (%v, %v)", reloaded.VirtualDesktop.Radar.Enabled, reloaded.VirtualDesktop.Radar.AgentAccess, enabled, agentAccess)
					}
					cfg = reloaded
				}
			}
			if cfg.Directories.DataDir == "" {
				cfg.Directories.DataDir = t.TempDir()
			}
			if !slices.Contains(SQLiteDatabasePaths(cfg), filepath.Join(cfg.Directories.DataDir, RadarDBFilename)) {
				t.Fatalf("SQLiteDatabasePaths missing %s", RadarDBFilename)
			}
		})
	}
}
