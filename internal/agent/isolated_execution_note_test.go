package agent

import (
	"context"
	"io"
	"log/slog"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/tools"
)

func toolDescription(t *testing.T, cfg *config.Config, name string) string {
	t.Helper()
	for _, s := range builtinToolSchemas(buildToolFlagsFromConfig(cfg)) {
		if s.Function != nil && s.Function.Name == name {
			return s.Function.Description
		}
	}
	t.Fatalf("tool %s missing", name)
	return ""
}

func TestIsolatedExecutionToolDescriptions(t *testing.T) {
	cfg := &config.Config{}
	cfg.Agent.AllowShell = true
	cfg.Agent.AllowPython = true
	for _, name := range []string{"execute_shell", "execute_python"} {
		if d := toolDescription(t, cfg, name); !strings.Contains(d, "isolated") || !strings.Contains(d, "workspace") {
			t.Errorf("%s secure description lacks isolation text: %s", name, d)
		}
	}
	cfg.Agent.AllowUnsafeHostExecution = true
	for _, name := range []string{"execute_shell", "execute_python"} {
		if d := toolDescription(t, cfg, name); strings.Contains(d, "isolated") {
			t.Errorf("%s host description mentions isolation: %s", name, d)
		}
	}
	if d := toolDescription(t, cfg, "execute_shell"); !strings.HasPrefix(d, "Run a shell command on the local system.") {
		t.Errorf("host execute_shell description changed: %s", d)
	}
}

func TestDispatchShellIsolatedAppendsWorkspaceNote(t *testing.T) {
	cfg := &config.Config{}
	cfg.Agent.AllowShell = true
	ctx := tools.WithRuntimePermissions(context.Background(), tools.RuntimePermissions{AllowShell: true})
	dc := &DispatchContext{Cfg: cfg, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	out := dispatchShellWithContext(ctx, ToolCall{Action: "execute_shell", Command: "echo hi"}, dc)
	if !strings.HasSuffix(strings.TrimSpace(out), isolatedExecutionWorkspaceNote) {
		t.Fatalf("missing isolation note: %s", out)
	}
}
