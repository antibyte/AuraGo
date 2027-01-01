package agent

import (
	"context"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/tools"
)

func TestPythonDispatchRecordsExecutionResult(t *testing.T) {
	cfg := &config.Config{}
	cfg.Agent.AllowPython = true
	cfg.Directories.ToolsDir = t.TempDir()
	cfg.Directories.WorkspaceDir = cfg.Directories.ToolsDir
	dc := &DispatchContext{Cfg: cfg, Logger: slog.New(slog.NewTextHandler(io.Discard, nil)), Manifest: tools.NewManifest(cfg.Directories.ToolsDir)}
	ctx := tools.WithRuntimePermissions(t.Context(), tools.RuntimePermissionsFromConfig(cfg))
	// No supervisor is installed. A failed launch must have a definite outcome
	// even when the script would have printed what looks like a success.
	for _, step := range []struct {
		call ToolCall
		want ToolResultStatus
	}{
		{ToolCall{Action: "save_tool", Name: "demo.py", Description: "Test", Code: "print('success')"}, ToolResultSuccess},
		{ToolCall{Action: "list_tools"}, ToolResultSuccess},
		{ToolCall{Action: "execute_python", Code: "print('success')"}, ToolResultFailed},
		{ToolCall{Action: "run_tool", Name: "demo.py"}, ToolResultFailed},
	} {
		var status ToolResultStatus
		out := dispatchPython(step.call, dc, context.WithValue(ctx, toolOutcomeKey{}, &status))
		if status != step.want {
			t.Errorf("%s status = %q, want %q (output %q)", step.call.Action, status, step.want, out)
		}
	}
}

func skillManualTestContext(t *testing.T) (*DispatchContext, *tools.SkillManager) {
	t.Helper()
	cfg := &config.Config{}
	cfg.Agent.AllowPython = true
	cfg.Directories.SkillsDir = t.TempDir()
	cfg.Directories.WorkspaceDir = t.TempDir()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	db, err := tools.InitSkillsDB(filepath.Join(t.TempDir(), "skills.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	mgr := tools.NewSkillManager(db, cfg.Directories.SkillsDir, logger)
	previous := tools.DefaultSkillManager()
	tools.SetDefaultSkillManager(mgr)
	t.Cleanup(func() { tools.SetDefaultSkillManager(previous) })
	return &DispatchContext{Cfg: cfg, Logger: logger}, mgr
}

func TestBuiltinSkillManualLookupDistinguishesMissingSkill(t *testing.T) {
	dc, mgr := skillManualTestContext(t)
	dc.Cfg.Tools.PDFExtractor.Enabled = true
	path := filepath.Join(dc.Cfg.Directories.SkillsDir, "pdf_extractor.json")
	if err := os.WriteFile(path, []byte(`{"name":"pdf_extractor","executable":"__builtin__","description":"Read PDFs"}`), 0600); err != nil {
		t.Fatal(err)
	}
	if err := mgr.SyncFromDisk(); err != nil {
		t.Fatal(err)
	}
	for _, step := range []struct {
		action, name, want string
		success            bool
	}{
		{"get_skill_documentation", "pdf_extractor", "no separate Markdown manual", true},
		{"get_skill_documentation", "not_installed", "not found", false},
		{"set_skill_documentation", "pdf_extractor", "PERMISSION DENIED", false},
	} {
		var status ToolResultStatus
		call := ToolCall{Action: step.action, Name: step.name, Params: map[string]any{"documentation": "must not be saved"}}
		out, ok := dispatchComm(context.WithValue(t.Context(), toolOutcomeKey{}, &status), call, dc)
		if !ok || (status == ToolResultSuccess) != step.success || !strings.Contains(out, step.want) {
			t.Errorf("%s %s status=%q output=%q", step.action, step.name, status, out)
		}
	}
	dc.Cfg.Tools.PDFExtractor.Enabled = false
	out, _ := dispatchComm(t.Context(), ToolCall{Action: "get_skill_documentation", Name: "pdf_extractor"}, dc)
	if !strings.Contains(out, "PERMISSION DENIED") {
		t.Errorf("disabled built-in: %q", out)
	}
	if _, err := os.Stat(filepath.Join(dc.Cfg.Directories.SkillsDir, "__builtin__.md")); !os.IsNotExist(err) {
		t.Errorf("unexpected shared built-in manual: %v", err)
	}
}

func TestCreatedSkillReportsReadinessAndDocumentation(t *testing.T) {
	dc, mgr := skillManualTestContext(t)
	cfg := dc.Cfg
	const name = "probe_echo"
	ctx := tools.WithRuntimePermissions(t.Context(), tools.RuntimePermissionsFromConfig(cfg))
	for _, step := range []struct {
		call ToolCall
		want string
	}{
		{ToolCall{Action: "create_skill_from_template", Name: name, Params: map[string]any{"name": name, "template": "minimal_skill", "documentation": "Initial manual"}}, "enabled=false"},
		{ToolCall{Action: "get_skill_documentation", Name: name}, "Initial manual"},
		{ToolCall{Action: "set_skill_documentation", Name: name, Params: map[string]any{"documentation": "Revised manual"}}, "saved"},
		{ToolCall{Action: "get_skill_documentation", Name: name}, "Revised manual"},
	} {
		var status ToolResultStatus
		out, ok := dispatchComm(context.WithValue(ctx, toolOutcomeKey{}, &status), step.call, dc)
		if !ok || status != ToolResultSuccess || !strings.Contains(out, step.want) || strings.Contains(out, "Use execute_skill") {
			t.Errorf("%s handled=%t status=%q output=%q", step.call.Action, ok, status, out)
		}
	}
	sk, err := mgr.GetSkillByName(name)
	if err != nil || sk == nil || sk.Enabled || sk.Origin != tools.OriginAgent || sk.Usage.Attempts != 0 {
		t.Fatalf("unexpected registry state: %+v, %v", sk, err)
	}
	tools.SetDefaultSkillManager(nil)
	var status ToolResultStatus
	call := ToolCall{Action: "create_skill_from_template", Name: "offline_echo", Params: map[string]any{"name": "offline_echo", "template": "minimal_skill"}}
	out, ok := dispatchComm(context.WithValue(ctx, toolOutcomeKey{}, &status), call, dc)
	if !ok || status != ToolResultFailed || !strings.Contains(out, "Do not recreate") {
		t.Errorf("registration failure: handled=%t status=%q output=%q", ok, status, out)
	}
}
