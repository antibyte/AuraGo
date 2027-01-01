package agent

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/ruview"
	"aurago/internal/security"
)

func TestRuViewStatusOutcomeDistinguishesStaleDataFromFailedRead(t *testing.T) {
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"status":"ready","source":"esp32","source_state":"waiting","waiting_for_frames":true}`))
	}))
	defer api.Close()
	cfg := &config.Config{RuView: config.DefaultRuViewConfig()}
	cfg.RuView.Mode, cfg.RuView.URL = "external", api.URL
	cfg.RuView.Enabled, cfg.RuView.AllowPrivate, cfg.RuView.AgentAccess = true, true, true
	vault, err := security.NewVault(strings.Repeat("01", 32), filepath.Join(t.TempDir(), "vault.bin"))
	if err != nil {
		t.Fatal(err)
	}
	if err := vault.WriteSecret(ruview.TokenKey, "test-ruview-token"); err != nil {
		t.Fatal(err)
	}
	manager := ruview.New(func() *config.Config { return cfg }, vault, testLogger)
	defer manager.Close()
	defer ruview.SetDefault(ruview.Default())
	ruview.SetDefault(manager)
	dc := &DispatchContext{Cfg: cfg, Logger: testLogger}
	var outcome ToolResultStatus
	ctx := context.WithValue(t.Context(), toolOutcomeKey{}, &outcome)
	call := ToolCall{Action: "ruview", Operation: "status"}
	out, handled := dispatchPlatform(ctx, call, dc)
	if !handled || outcome != ToolResultSuccess || !strings.Contains(out, `"fresh":false`) {
		t.Fatalf("waiting status: %s %s", outcome, out)
	}
	api.Close()
	outcome = ""
	out, _ = dispatchPlatform(ctx, call, dc)
	if outcome == ToolResultSuccess || classifyLegacyToolResult(out) != ToolResultFailed {
		t.Fatalf("failed probe: %s %s", outcome, out)
	}
}

func TestRuViewDiscoveryRequiresBothGrants(t *testing.T) {
	c := &config.Config{}
	for _, tc := range []struct{ enabled, agent, want bool }{{false, false, false}, {true, false, false}, {false, true, false}, {true, true, true}} {
		c.RuView.Enabled, c.RuView.AgentAccess = tc.enabled, tc.agent
		if got := containsName(ToolNamesFromConfig(c), "ruview"); got != tc.want {
			t.Fatalf("discovery: enabled=%v agent=%v got=%v", tc.enabled, tc.agent, got)
		}
	}
}

func TestRuViewSchemaHasOnlyFixedReadOperations(t *testing.T) {
	schemas := BuildNativeToolSchemas("", nil, ToolFeatureFlags{RuViewEnabled: true}, slog.Default())
	for _, tool := range schemas {
		if tool.Function != nil && tool.Function.Name == "ruview" {
			data, err := json.Marshal(tool.Function.Parameters)
			if err != nil {
				t.Fatal(err)
			}
			text := string(data)
			for _, read := range []string{"status", "nodes", "sensing", "model_info", "recordings", "presence"} {
				if !strings.Contains(text, `"`+read+`"`) {
					t.Fatal("missing read operation", read)
				}
			}
			if !strings.Contains(tool.Function.Description, "fresh: false") || !strings.Contains(tool.Function.Description, "not a sensor") {
				t.Fatal("description missing presence caveat", tool.Function.Description)
			}
			for _, write := range []string{"flash", "start", "delete", "calibrate", "url", "token"} {
				if strings.Contains(text, `"`+write+`"`) {
					t.Fatal("unsafe agent parameter", write)
				}
			}
			return
		}
	}
	t.Fatal("RuView schema missing")
}
