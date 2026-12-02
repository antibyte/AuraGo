package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"unicode/utf8"
)

var unkernelLangs = []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}

func unkernelConfigLang(t *testing.T, section, lang string) map[string]string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("lang", "config", section, lang+".json"))
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]string
	if err := json.Unmarshal(data, &m); err != nil {
		t.Fatalf("%s/%s: %v", section, lang, err)
	}
	return m
}

func TestConfigUnkernelBlockIsWired(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("cfg", "virtual_desktop.js"))
	if err != nil {
		t.Fatal(err)
	}
	src := string(data)
	for _, marker := range []string{
		"html += vdCfgUnkernel();",
		"function vdCfgUnkernel()",
		"const prefix = 'config.unkernel.';",
		"'unkernel.enabled'",
		"'unkernel.agent_access'",
		"'unkernel.network.enabled'",
		"'unkernel.network.allow_lan'",
		`data-path="unkernel.network.allowed_hosts" data-type="array-lines"`,
	} {
		if !strings.Contains(src, marker) {
			t.Errorf("virtual_desktop.js lacks %q", marker)
		}
	}
}

func TestConfigUnkernelTranslations(t *testing.T) {
	keys := map[string][]string{
		"common":          {"config.unkernel.title", "config.unkernel.help", "config.unkernel.enabled", "config.unkernel.agent_access", "config.unkernel.network_enabled", "config.unkernel.network_allow_lan", "config.unkernel.network_allowed_hosts"},
		"virtual_desktop": {"config.unkernel.enabled_help", "config.unkernel.agent_access_help", "config.unkernel.network_enabled_help", "config.unkernel.network_allow_lan_help", "config.unkernel.network_allowed_hosts_help"},
	}
	for section, sectionKeys := range keys {
		english := unkernelConfigLang(t, section, "en")
		for _, lang := range unkernelLangs {
			m := unkernelConfigLang(t, section, lang)
			for _, key := range sectionKeys {
				if v := strings.TrimSpace(m[key]); v == "" || strings.ContainsRune(v, utf8.RuneError) {
					t.Errorf("%s/%s: %s missing or broken", section, lang, key)
				}
				if lang != "en" && key != "config.unkernel.title" && m[key] == english[key] {
					t.Errorf("%s/%s: %s is untranslated", section, lang, key)
				}
				if lang == "de" {
					for _, formal := range []string{" Sie ", " Ihre ", " Ihnen "} {
						if strings.Contains(" "+m[key]+" ", formal) {
							t.Errorf("de: %s uses formal address", key)
						}
					}
				}
			}
		}
	}
}
