package tools

import (
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/config"
	"aurago/internal/wasbas/project"
)

// The tools package may not import internal/wasbas/project (Part 0 section 3), so it mirrors the project limits.
func TestWasBasWorkspaceLimitsMatchTheProjectPackage(t *testing.T) {
	if wasbasMaxFiles != project.MaxFiles || wasbasMaxSourceBytes != project.MaxSourceBytes || wasbasMaxManifestBytes != project.MaxManifestBytes || wasbasManifestName != project.ManifestName {
		t.Fatal("the wasbas tool limits drifted from internal/wasbas/project")
	}
}

func TestWasBasWorkspacePathStaysBelowWasBas(t *testing.T) {
	for _, tc := range []struct{ raw, want string }{
		{"WasBas/demo", "WasBas/demo"},
		{"wasbas/demo/src/main.bas", "WasBas/demo/src/main.bas"},
		{" /WasBas/demo/ ", "WasBas/demo"},
		{"WasBas\x5cdemo\x5cmain.bas", "WasBas/demo/main.bas"},
		{"WasBas/my demo_1.2-x/a b.bas", "WasBas/my demo_1.2-x/a b.bas"},
	} {
		got, segs, err := wasbasWorkspacePath(tc.raw)
		if err != nil || got != tc.want || len(segs) < 2 || segs[0] != "WasBas" {
			t.Errorf("%q = %q %v %v, want %q", tc.raw, got, segs, err, tc.want)
		}
	}
	for _, raw := range []string{"", "demo/main.bas", "WasBas", "WasBas/", "Other/WasBas/demo", "WasBas/../x.bas", "WasBas/demo/../../x.bas", "WasBas/./demo", "WasBas/demo /main.bas", "WasBas/demo./x.bas", "WasBas/-demo", "WasBas/demo//main.bas", "C:/WasBas/demo", "WasBas/de\x00mo", "//server/WasBas/demo"} {
		if got, _, err := wasbasWorkspacePath(raw); err == nil {
			t.Errorf("%q was accepted as %q", raw, got)
		}
	}
}

func TestWasBasSaveCreatesTheManifestAndPathsReadTheProject(t *testing.T) {
	cfg := testVirtualDesktopConfig(t)
	code := wasbasProgram(`Print "Hello, WasBas!"`)
	out, exec := wasbasCall(t, cfg, WasBasRequest{Operation: "save", Path: "WasBas/hello/src/main.bas", Code: code})
	if out.Status != "ok" || out.Operation != "save" || !out.ManifestCreated || out.Project != "WasBas/hello" || out.Entry != "src/main.bas" || exec.Event != nil {
		t.Fatalf("save = %s", exec.Output)
	}
	projectDir := filepath.Join(cfg.VirtualDesktop.WorkspaceDir, "WasBas", "hello")
	manifest, err := os.ReadFile(filepath.Join(projectDir, "wasbas.json"))
	if err != nil || string(manifest) != "{\n  \"entry\": \"src/main.bas\"\n}\n" {
		t.Fatalf("manifest = %q %v", manifest, err)
	}
	if source, err := os.ReadFile(filepath.Join(projectDir, "src", "main.bas")); err != nil || string(source) != code {
		t.Fatalf("source = %q %v", source, err)
	}
	// A second file keeps the manifest, and the answer says which file is the entry.
	out, exec = wasbasCall(t, cfg, WasBasRequest{Operation: "save", Path: "WasBas/hello/src/util.bas", Code: wasbasProgram("' helper")})
	if out.Status != "ok" || out.ManifestCreated || out.Entry != "src/main.bas" || out.Note == "" {
		t.Fatalf("second save = %s", exec.Output)
	}
	if again, _ := os.ReadFile(filepath.Join(projectDir, "wasbas.json")); string(again) != string(manifest) {
		t.Fatalf("the manifest changed: %q", again)
	}
	// run reads the project folder, check reads one file as a one-file project (Part 0 P2-14).
	out, exec = wasbasCall(t, cfg, WasBasRequest{Operation: "run", Path: "WasBas/hello"})
	if out.Status != "ok" || out.Stop != "done" || out.Stdout != "Hello, WasBas!\n" || out.Entry != "src/main.bas" || out.Path != "WasBas/hello" {
		t.Fatalf("run path = %s", exec.Output)
	}
	out, exec = wasbasCall(t, cfg, WasBasRequest{Operation: "check", Path: "wasbas/hello/src/util.bas"})
	if out.Status != "ok" || !out.OK || out.Entry != "src/util.bas" || out.Path != "WasBas/hello/src/util.bas" {
		t.Fatalf("check file = %s", exec.Output)
	}
	off := testVirtualDesktopConfig(t)
	off.VirtualDesktop.Enabled = false
	if out, exec := wasbasCall(t, off, WasBasRequest{Operation: "run", Code: code}); out.Status != "ok" || out.Stdout != "Hello, WasBas!\n" {
		t.Fatalf("inline code must run without the desktop: %s", exec.Output)
	}
	for _, tc := range []struct {
		cfg    *config.Config
		req    WasBasRequest
		status string
		code   string
	}{
		{off, WasBasRequest{Operation: "run", Path: "WasBas/hello"}, "policy_denied", "desktop_unavailable"},
		{cfg, WasBasRequest{Operation: "run", Path: "WasBas/missing"}, "error", "not_found"},
		{cfg, WasBasRequest{Operation: "check", Path: "Documents/notes.bas"}, "error", "bad_path"},
		{cfg, WasBasRequest{Operation: "run", Path: "WasBas/hello/src"}, "error", "bad_path"},
	} {
		out, exec := wasbasCall(t, tc.cfg, tc.req)
		if out.Status != tc.status || out.Code != tc.code {
			t.Errorf("%s %s = %s, want %s/%s", tc.req.Operation, tc.req.Path, exec.Output, tc.status, tc.code)
		}
	}
}

func TestWasBasSaveAndOpenAreDeniedWhileTheGatesAreClosed(t *testing.T) {
	for _, gate := range []struct {
		name   string
		code   string
		mutate func(*config.Config)
	}{
		{"desktop off", "desktop_unavailable", func(c *config.Config) { c.VirtualDesktop.Enabled = false }},
		{"agent control off", "desktop_agent_control_disabled", func(c *config.Config) { c.VirtualDesktop.AllowAgentControl = false }},
		{"desktop tools disabled", "desktop_agent_control_disabled", func(c *config.Config) { c.Tools.VirtualDesktop.Enabled = false }},
		{"read-only desktop", "desktop_readonly", func(c *config.Config) { c.VirtualDesktop.ReadOnly = true }},
	} {
		cfg := testVirtualDesktopConfig(t)
		gate.mutate(cfg)
		for _, req := range []WasBasRequest{{Operation: "save", Path: "WasBas/gated/main.bas", Code: wasbasProgram("Print 1")}, {Operation: "open", Path: "WasBas/gated"}, {Operation: "open"}} {
			out, exec := wasbasCall(t, cfg, req)
			if out.Status != "policy_denied" || out.Code != gate.code || exec.Event != nil {
				t.Errorf("%s, %s: %s", gate.name, req.Operation, exec.Output)
			}
		}
		if _, err := os.Stat(filepath.Join(cfg.VirtualDesktop.WorkspaceDir, "WasBas")); !os.IsNotExist(err) {
			t.Errorf("%s: save wrote to the workspace (%v)", gate.name, err)
		}
	}
}

func TestWasBasOpenSendsTheOpenAppEvent(t *testing.T) {
	cfg := testVirtualDesktopConfig(t)
	if out, exec := wasbasCall(t, cfg, WasBasRequest{Operation: "save", Path: "WasBas/hello/src/main.bas", Code: wasbasProgram(`Print "hi"`)}); out.Status != "ok" {
		t.Fatalf("save = %s", exec.Output)
	}
	for _, tc := range []struct{ path, want string }{
		{"WasBas/hello", "WasBas/hello"},
		{"wasbas/hello/src/main.bas", "WasBas/hello/src/main.bas"},
	} {
		out, exec := wasbasCall(t, cfg, WasBasRequest{Operation: "open", Path: tc.path})
		if out.Status != "ok" || out.Path != tc.want || exec.Event == nil || exec.Event.Type != "open_app" || exec.Event.ID == "" {
			t.Fatalf("open %q = %s %+v", tc.path, exec.Output, exec.Event)
		}
		payload, _ := exec.Event.Payload.(map[string]interface{})
		if payload["app_id"] != "wasbas" || payload["path"] != tc.want {
			t.Fatalf("open %q payload = %v", tc.path, payload)
		}
	}
	out, exec := wasbasCall(t, cfg, WasBasRequest{Operation: "open"})
	if out.Status != "ok" || exec.Event == nil {
		t.Fatalf("open without path = %s", exec.Output)
	}
	if payload, _ := exec.Event.Payload.(map[string]interface{}); payload["app_id"] != "wasbas" || payload["path"] != nil {
		t.Fatalf("open without path payload = %v", exec.Event.Payload)
	}
	out, exec = wasbasCall(t, cfg, WasBasRequest{Operation: "open", Path: "WasBas/nothing"})
	if out.Status != "error" || out.Code != "not_found" || exec.Event != nil {
		t.Fatalf("open of a missing project = %s", exec.Output)
	}
}
