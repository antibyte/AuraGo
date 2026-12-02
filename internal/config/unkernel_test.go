package config

import (
	"bytes"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

func TestUnkernelDefaultsOn(t *testing.T) {
	for name, content := range map[string]string{
		"empty file":   "{}\n",
		"null section": "unkernel:\n",
	} {
		cfg := loadRetroGamesYAML(t, content)
		nw := cfg.Unkernel.Network
		if !cfg.Unkernel.Enabled || !cfg.Unkernel.AgentAccess || !nw.Enabled || nw.AllowLAN || nw.AllowedHosts == nil || len(nw.AllowedHosts) != 0 {
			t.Fatalf("%s: unkernel = %+v, want enabled, agent access on, network on, no LAN, empty allowed_hosts", name, cfg.Unkernel)
		}
	}
	if cfg := loadRetroGamesYAML(t, "unkernel:\n  agent_access: false\n"); cfg.Unkernel.AgentAccess || !cfg.Unkernel.Enabled {
		t.Fatalf("agent access off = %+v", cfg.Unkernel)
	}
	if cfg := loadRetroGamesYAML(t, "unkernel:\n  enabled: false\n"); cfg.Unkernel.Enabled {
		t.Fatal("explicit off ignored")
	}
	if cfg := loadRetroGamesYAML(t, "unkernel:\n  network:\n    enabled: false\n"); cfg.Unkernel.Network.Enabled || !cfg.Unkernel.Enabled {
		t.Fatalf("network off = %+v", cfg.Unkernel)
	}
}

func TestUnkernelAllowedHostsAreTrimmed(t *testing.T) {
	cfg := loadRetroGamesYAML(t, "unkernel:\n  network:\n    allow_lan: true\n    allowed_hosts: [' 10.0.0.0/8 ', '', 'nas.lan:445']\n")
	if got := strings.Join(cfg.Unkernel.Network.AllowedHosts, ","); !cfg.Unkernel.Network.AllowLAN || got != "10.0.0.0/8,nas.lan:445" {
		t.Fatalf("network = %+v", cfg.Unkernel.Network)
	}
}

func TestUnkernelTemplateMatchesLoadDefaults(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("..", "..", "config_template.yaml"))
	if err != nil {
		t.Fatalf("read config_template.yaml: %v", err)
	}
	var doc map[string]yaml.Node
	if err := yaml.Unmarshal(data, &doc); err != nil {
		t.Fatalf("parse template: %v", err)
	}
	node, ok := doc["unkernel"]
	if !ok {
		t.Fatal("config_template.yaml has no unkernel: block")
	}
	raw, err := yaml.Marshal(&node)
	if err != nil {
		t.Fatal(err)
	}
	var tpl UnkernelConfig
	dec := yaml.NewDecoder(bytes.NewReader(raw))
	dec.KnownFields(true)
	if err := dec.Decode(&tpl); err != nil {
		t.Fatalf("decode unkernel block: %v", err)
	}
	if loaded := loadRetroGamesYAML(t, "{}\n").Unkernel; !reflect.DeepEqual(tpl, loaded) {
		t.Fatalf("template = %+v, defaults = %+v", tpl, loaded)
	}
}
