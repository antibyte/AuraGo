package config

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"

	"gopkg.in/yaml.v3"
)

func TestUnkernelDefaultsOn(t *testing.T) {
	for name, content := range map[string]string{
		"empty file":   "{}\n",
		"null section": "unkernel:\n",
	} {
		if cfg := loadRetroGamesYAML(t, content); !cfg.Unkernel.Enabled {
			t.Fatalf("%s: unkernel = %+v, want enabled", name, cfg.Unkernel)
		}
	}
	if cfg := loadRetroGamesYAML(t, "unkernel:\n  enabled: false\n"); cfg.Unkernel.Enabled {
		t.Fatal("explicit off ignored")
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
	if loaded := loadRetroGamesYAML(t, "{}\n").Unkernel; tpl != loaded {
		t.Fatalf("template = %+v, defaults = %+v", tpl, loaded)
	}
}
