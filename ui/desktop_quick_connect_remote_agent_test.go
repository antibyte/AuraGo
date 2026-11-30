package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestQuickConnectRemoteAgentWiring(t *testing.T) {
	builder, err := os.ReadFile(filepath.Join("..", "scripts", "build-ui-bundles.js"))
	if err != nil {
		t.Fatal(err)
	}
	b := string(builder)
	agent := strings.Index(b, "'ui/js/desktop/apps/quickconnect-remote-agent.js'")
	launchpad := strings.Index(b, "'ui/js/desktop/apps/quickconnect-launchpad-chat.js'")
	if agent < 0 || launchpad < 0 || agent > launchpad {
		t.Fatal("quickconnect-remote-agent.js must be bundled before quickconnect-launchpad-chat.js")
	}
	module, err := os.ReadFile(filepath.Join("js", "desktop", "apps", "quickconnect-remote-agent.js"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(module), "protocol === '' || protocol === 'ssh'") || !strings.Contains(string(module), "device.quick_connect !== true") {
		t.Fatal("canInstall must accept only quick-connect SSH devices")
	}
	menu, err := os.ReadFile(filepath.Join("js", "desktop", "apps", "quickconnect-launchpad-chat.js"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(menu), "QuickConnectRemoteAgent.canInstall(device)") {
		t.Fatal("device context menu must offer the remote agent install")
	}
	keys := regexpKeys(t, string(module))
	for _, lang := range []string{"en", "cs", "da", "de", "el", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		data, err := os.ReadFile(filepath.Join("lang", "desktop", lang+".json"))
		if err != nil {
			t.Fatal(err)
		}
		var table map[string]string
		if err := json.Unmarshal(data, &table); err != nil {
			t.Fatal(err)
		}
		for _, key := range keys {
			if strings.TrimSpace(table[key]) == "" {
				t.Errorf("%s.json is missing %s", lang, key)
			}
		}
	}
	if len(keys) < 40 {
		t.Fatalf("found only %d remote agent keys", len(keys))
	}
}

// regexpKeys lists every desktop.qc_remote_agent_* key the module uses, plus the menu key.
func regexpKeys(t *testing.T, module string) []string {
	t.Helper()
	seen := map[string]bool{"desktop.qc_remote_agent_menu": true}
	for _, part := range strings.Split(module, "'desktop.qc_remote_agent_")[1:] {
		end := strings.Index(part, "'")
		if end > 0 {
			seen["desktop.qc_remote_agent_"+part[:end]] = true
		}
	}
	out := make([]string, 0, len(seen))
	for k := range seen {
		out = append(out, k)
	}
	return out
}
