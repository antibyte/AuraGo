package ui

import (
	"encoding/json"
	"regexp"
	"testing"
)

func TestGermanConfigIntegrationHelpUsesInformalAddress(t *testing.T) {
	formalAddress := regexp.MustCompile(`\b(?:Sie|Ihnen|Ihr(?:e|em|en|er|es)?)\b`)
	checks := []struct {
		file string
		keys []string
	}{
		{"lang/config/tts/de.json", []string{"config.tts.piper_image_help"}},
		{"lang/config/treg/de.json", []string{"config.treg.enabled_help", "config.treg.token_help", "config.treg.search_help"}},
		{"lang/config/homepage/de.json", []string{"config.homepage.deploy_password_help"}},
		{"lang/config/google_workspace/de.json", []string{"config.google_workspace.enabled_help"}},
		{"lang/config/remote_control/de.json", []string{"config.remote_control.ssh_insecure_host_key_help"}},
		{"lang/config/mcp_server/de.json", []string{"config.mcp_server.token_help"}},
	}
	for _, check := range checks {
		var values map[string]string
		if err := json.Unmarshal([]byte(mustReadUIFile(t, check.file)), &values); err != nil {
			t.Fatalf("unmarshal %s: %v", check.file, err)
		}
		for _, key := range check.keys {
			value := values[key]
			if value == "" {
				t.Fatalf("%s is empty in %s", key, check.file)
			}
			if formalAddress.MatchString(value) {
				t.Fatalf("%s in %s still uses formal address", key, check.file)
			}
		}
	}
}
