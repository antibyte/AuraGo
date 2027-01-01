package tools

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"testing"
	"time"
)

// setupDummySkill creates a minimal skill in skillsDir so that
// ExecuteSkill reaches the args-size validation path.
func setupDummySkill(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()

	// ListSkills expects .json files directly in skillsDir.
	manifest := SkillManifest{
		Name:       "big_args_test",
		Executable: "run.py",
	}
	data, _ := json.Marshal(manifest)
	if err := os.WriteFile(filepath.Join(dir, "big_args_test.json"), data, 0644); err != nil {
		t.Fatalf("write manifest: %v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, "run.py"), []byte("pass\n"), 0644); err != nil {
		t.Fatalf("write script: %v", err)
	}
	return dir
}

func setupEnvEchoSkill(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()

	executable := "run.sh"
	script := `#!/usr/bin/env bash
set -euo pipefail
# Skills receive their JSON arguments on stdin. Consume them before exiting so
# the fixture follows the execution contract even when the race detector is slow.
IFS= read -r _skill_input || true
if [[ -n "${AURAGO_MASTER_KEY:-}" || -n "${OPENAI_API_KEY:-}" || -n "${CUSTOM_PASSWORD:-}" ]]; then
  echo leaked
  exit 0
fi
if [[ "${SAFE_SKILL_ENV_TEST:-}" == "visible" ]]; then
  echo safe_visible
else
  echo safe_missing
fi
`
	if runtime.GOOS == "windows" {
		executable = "run.ps1"
		script = `# Skills receive their JSON arguments on stdin. Consume them before exiting so
# the fixture follows the execution contract even when the race detector is slow.
[Console]::In.ReadToEnd() | Out-Null
if ($env:AURAGO_MASTER_KEY -or $env:OPENAI_API_KEY -or $env:CUSTOM_PASSWORD) {
  Write-Output "leaked"
  exit 0
}
if ($env:SAFE_SKILL_ENV_TEST -eq "visible") {
  Write-Output "safe_visible"
} else {
  Write-Output "safe_missing"
}
`
	} else if _, err := exec.LookPath("bash"); err != nil {
		t.Skip("bash not available")
	}

	manifest := SkillManifest{
		Name:       "env_echo",
		Executable: executable,
	}
	data, _ := json.Marshal(manifest)
	if err := os.WriteFile(filepath.Join(dir, "env_echo.json"), data, 0644); err != nil {
		t.Fatalf("write manifest: %v", err)
	}
	mode := os.FileMode(0644)
	if runtime.GOOS != "windows" {
		mode = 0755
	}
	if err := os.WriteFile(filepath.Join(dir, executable), []byte(script), mode); err != nil {
		t.Fatalf("write script: %v", err)
	}
	return dir
}

func TestExecuteSkill_RejectsOversizedArgs(t *testing.T) {
	skillsDir := setupDummySkill(t)
	workspaceDir := t.TempDir()

	bigValue := strings.Repeat("x", maxSkillArgsBytes+1)
	args := map[string]interface{}{"data": bigValue}

	_, err := ExecuteSkill(context.Background(), skillsDir, workspaceDir, "big_args_test", args)
	if err == nil {
		t.Fatal("expected error for oversized args, got nil")
	}
	if !strings.Contains(err.Error(), "too large") {
		t.Errorf("unexpected error: %v", err)
	}
}

func TestExecuteSkillWithSecrets_RejectsOversizedArgs(t *testing.T) {
	skillsDir := setupDummySkill(t)
	workspaceDir := t.TempDir()

	bigValue := strings.Repeat("x", maxSkillArgsBytes+1)
	args := map[string]interface{}{"data": bigValue}

	_, err := ExecuteSkillWithSecrets(context.Background(), skillsDir, workspaceDir, "big_args_test", args, nil, nil, "", "", nil)
	if err == nil {
		t.Fatal("expected error for oversized args, got nil")
	}
	if !strings.Contains(err.Error(), "too large") {
		t.Errorf("unexpected error: %v", err)
	}
}

func TestExecuteSkillFiltersSensitiveEnvironment(t *testing.T) {
	t.Setenv("AURAGO_MASTER_KEY", "must-not-pass")
	t.Setenv("OPENAI_API_KEY", "must-not-pass")
	t.Setenv("CUSTOM_PASSWORD", "must-not-pass")
	t.Setenv("SAFE_SKILL_ENV_TEST", "visible")

	for _, tc := range []struct {
		name string
		run  func(context.Context, string, string) (string, error)
	}{
		{
			name: "plain",
			run: func(ctx context.Context, skillsDir, workspaceDir string) (string, error) {
				return ExecuteSkill(ctx, skillsDir, workspaceDir, "env_echo", nil)
			},
		},
		{
			name: "with_empty_secret_options",
			run: func(ctx context.Context, skillsDir, workspaceDir string) (string, error) {
				return ExecuteSkillWithSecrets(ctx, skillsDir, workspaceDir, "env_echo", nil, nil, nil, "", "", nil)
			},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			out, err := tc.run(context.Background(), setupEnvEchoSkill(t), t.TempDir())
			if err != nil {
				t.Fatalf("ExecuteSkill returned error: %v output=%s", err, out)
			}
			if strings.Contains(out, "leaked") {
				t.Fatalf("skill inherited sensitive environment: %s", out)
			}
			if strings.Contains(out, "safe_missing") || !strings.Contains(out, "safe_") {
				t.Fatalf("skill did not inherit safe environment value: %s", out)
			}
		})
	}
}

func TestExecutePythonSkillCreatesVenvLazily(t *testing.T) {
	requireHostPython(t)

	skillsDir := t.TempDir()
	workspaceDir := t.TempDir()
	manifest := SkillManifest{Name: "lazy_python", Executable: "run.py"}
	data, err := json.Marshal(manifest)
	if err != nil {
		t.Fatalf("marshal manifest: %v", err)
	}
	if err := os.WriteFile(filepath.Join(skillsDir, "lazy_python.json"), data, 0o600); err != nil {
		t.Fatalf("write manifest: %v", err)
	}
	script := "import json, sys\nprint(json.load(sys.stdin)['value'])\n"
	if err := os.WriteFile(filepath.Join(skillsDir, "run.py"), []byte(script), 0o600); err != nil {
		t.Fatalf("write Python skill: %v", err)
	}

	out, err := ExecuteSkill(context.Background(), skillsDir, workspaceDir, "lazy_python", map[string]interface{}{"value": "lazy-skill-ok"})
	if err != nil {
		t.Fatalf("ExecuteSkill() lazy venv error = %v, output = %q", err, out)
	}
	if !strings.Contains(out, "lazy-skill-ok") {
		t.Fatalf("ExecuteSkill() output = %q, want lazy-skill-ok", out)
	}
	if _, err := os.Stat(GetPipBin(workspaceDir)); err != nil {
		t.Fatalf("venv pip missing after lazy Python skill: %v", err)
	}
}

func TestExecuteSkillRequiresPythonPermission(t *testing.T) {
	ClearRuntimePermissionsForTest()
	t.Cleanup(func() {
		ConfigureRuntimePermissions(defaultRuntimePermissionsForTests())
	})

	_, err := ExecuteSkill(context.Background(), setupDummySkill(t), t.TempDir(), "big_args_test", nil)
	if err == nil || !strings.Contains(err.Error(), "python execution is disabled") {
		t.Fatalf("ExecuteSkill error = %v, want python permission denial", err)
	}
}

func TestExecuteSkillWithSecretsRequiresPythonPermission(t *testing.T) {
	ClearRuntimePermissionsForTest()
	t.Cleanup(func() {
		ConfigureRuntimePermissions(defaultRuntimePermissionsForTests())
	})

	_, err := ExecuteSkillWithSecrets(context.Background(), setupDummySkill(t), t.TempDir(), "big_args_test", nil, nil, nil, "", "", nil)
	if err == nil || !strings.Contains(err.Error(), "python execution is disabled") {
		t.Fatalf("ExecuteSkillWithSecrets error = %v, want python permission denial", err)
	}
}

func TestBuildSandboxSkillExecCodeUsesBase64Args(t *testing.T) {
	skillCode := "def test_skill(**kwargs):\n    return kwargs\n\nif __name__ == \"__main__\":\n    pass\n"
	argsBytes := []byte(`{"name":"x' ); import os; #"}`)
	code, err := buildSandboxSkillExecCode("test_skill", skillCode, argsBytes, "")
	if err != nil {
		t.Fatalf("buildSandboxSkillExecCode failed: %v", err)
	}

	encoded := base64.StdEncoding.EncodeToString(argsBytes)
	if !strings.Contains(code, "base64.b64decode") {
		t.Fatalf("expected base64 decode in generated code, got %q", code)
	}
	if !strings.Contains(code, encoded) {
		t.Fatalf("expected encoded args in generated code")
	}
	if strings.Contains(code, string(argsBytes)) {
		t.Fatalf("raw args JSON should not be embedded directly in generated code: %q", code)
	}
	if strings.Contains(code, "if __name__") {
		t.Fatalf("main block should be stripped from generated sandbox code")
	}
}

func TestExecuteSkillWrapsListSkillsError(t *testing.T) {
	skillsDir := setupDummySkill(t)
	workspaceDir := t.TempDir()
	args := map[string]interface{}{"bad": func() {}}
	_, err := ExecuteSkill(context.Background(), skillsDir, workspaceDir, "big_args_test", args)
	if err == nil {
		t.Fatal("expected marshal error")
	}
	if !strings.Contains(err.Error(), "failed to serialize args JSON") {
		t.Fatalf("unexpected error text: %v", err)
	}
	var marshalErr *json.UnsupportedTypeError
	if !errors.As(err, &marshalErr) {
		t.Fatalf("expected wrapped *json.UnsupportedTypeError, got %T: %v", err, err)
	}
}

func TestExecuteSkillWithSecretsWrapsListSkillsError(t *testing.T) {
	skillsDir := setupDummySkill(t)
	workspaceDir := t.TempDir()
	args := map[string]interface{}{"bad": func() {}}
	_, err := ExecuteSkillWithSecrets(context.Background(), skillsDir, workspaceDir, "big_args_test", args, nil, nil, "", "", nil)
	if err == nil {
		t.Fatal("expected marshal error")
	}
	if !strings.Contains(err.Error(), "failed to serialize args JSON") {
		t.Fatalf("unexpected error text: %v", err)
	}
	var marshalErr *json.UnsupportedTypeError
	if !errors.As(err, &marshalErr) {
		t.Fatalf("expected wrapped *json.UnsupportedTypeError, got %T: %v", err, err)
	}
}

func TestExecuteSkillWithSecretsRejectsInvalidExecutablePath(t *testing.T) {
	dir := t.TempDir()
	manifest := SkillManifest{
		Name:       "bad_path_skill",
		Executable: "../escape.py",
	}
	data, _ := json.Marshal(manifest)
	if err := os.WriteFile(filepath.Join(dir, "bad_path_skill.json"), data, 0644); err != nil {
		t.Fatalf("write manifest: %v", err)
	}

	_, err := ExecuteSkillWithSecrets(context.Background(), dir, t.TempDir(), "bad_path_skill", nil, nil, nil, "", "", nil)
	if err == nil {
		t.Fatal("expected invalid executable path error")
	}
	if !strings.Contains(err.Error(), "invalid executable path") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestPythonPackagesForImportsSortsAndDeduplicates(t *testing.T) {
	imports := map[string]bool{
		"requests": true,
		"json":     true,
		"bs4":      true,
		"PIL":      true,
		"yaml":     true,
	}

	got := pythonPackagesForImports(imports)
	want := []string{"Pillow", "beautifulsoup4", "pyyaml", "requests"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("packages = %v, want %v", got, want)
	}
}

func TestParsePipShowInstalledPackagesParsesBatchOutput(t *testing.T) {
	output := []byte("Name: requests\nVersion: 2.32.0\n\nWARNING: Package(s) not found: missing\n\nName: beautifulsoup4\nVersion: 4.12.3\n")
	installed := parsePipShowInstalledPackages(output)
	if !installed["requests"] {
		t.Fatal("expected requests to be detected as installed")
	}
	if !installed["beautifulsoup4"] {
		t.Fatal("expected beautifulsoup4 to be detected as installed")
	}
	if installed["missing"] {
		t.Fatal("did not expect missing package to be marked installed")
	}
}

func TestMissingPythonPackagesUsesCaseInsensitiveComparison(t *testing.T) {
	packages := []string{"Pillow", "beautifulsoup4", "requests"}
	installed := map[string]bool{"pillow": true, "requests": true}
	got := missingPythonPackages(packages, installed)
	want := []string{"beautifulsoup4"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("missing = %v, want %v", got, want)
	}
}

func TestRunTimedCommandDoesNotInheritSensitiveEnv(t *testing.T) {
	setSensitiveEnvForSubprocessTest(t)
	t.Setenv("AURAGO_FAKE_PYTHON", "1")

	output, err := runTimedCommand(t.TempDir(), 5*time.Second, os.Args[0])
	if err != nil {
		t.Fatalf("runTimedCommand() error = %v, output = %q", err, output)
	}
	assertCleanFakePythonOutput(t, string(output))
}

func TestSandboxSkillRunsStdinPrograms(t *testing.T) {
	requireHostPython(t)
	python := "python"
	if _, err := exec.LookPath("python3"); runtime.GOOS != "windows" && err == nil {
		python = "python3"
	}
	for _, source := range []string{
		"import sys, json\nif __name__ == '__main__':\n    print(json.load(sys.stdin)['value'])",
		"import json\nprint(json.loads(input())['value'])",
	} {
		code, err := buildSandboxSkillExecCode("stats", source, []byte(`{"value":"O'Brien\nnext"}`), "")
		if err != nil {
			t.Fatal(err)
		}
		out, err := exec.CommandContext(t.Context(), python, "-I", "-c", code).CombinedOutput()
		if err != nil || strings.TrimSpace(strings.ReplaceAll(string(out), "\r\n", "\n")) != "O'Brien\nnext" {
			t.Fatalf("stdin program: %q, %v", out, err)
		}
	}
}

func TestBuildSandboxSkillExecCode_RejectsMissingFunction(t *testing.T) {
	skillCode := "def other_func():\n    pass\n\nif __name__ == '__main__':\n    pass\n"
	_, err := buildSandboxSkillExecCode("my_skill", skillCode, []byte("{}"), "")
	if err == nil {
		t.Fatal("expected error for missing function, got nil")
	}
	if !strings.Contains(err.Error(), "does not define the expected function") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestBuildSandboxSkillExecCode_StripsMainBlockCorrectly(t *testing.T) {
	skillCode := "# if __name__ comment\ndef my_skill(x):\n    return x\n\nif __name__ == '__main__':\n    pass\n"
	code, err := buildSandboxSkillExecCode("my_skill", skillCode, []byte(`{"x":1}`), "")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if strings.Contains(code, "if __name__ == '__main__'") {
		t.Errorf("main block should be stripped, got:\n%s", code)
	}
	if !strings.Contains(code, "def my_skill(x)") {
		t.Error("function definition should be preserved")
	}
}

func TestExecuteSkillInSandbox_RejectPathTraversal(t *testing.T) {
	dir := t.TempDir()
	_, err := ExecuteSkillInSandbox(dir, "../etc/passwd", nil, nil, nil, 0, nil, "", "", nil)
	if err == nil {
		t.Fatal("expected error for path traversal skill name")
	}
}

func TestExecuteSkillInSandbox_RejectMissingSkill(t *testing.T) {
	dir := t.TempDir()
	_, err := ExecuteSkillInSandbox(dir, "nonexistent", nil, nil, nil, 0, nil, "", "", nil)
	if err == nil {
		t.Fatal("expected error for missing skill")
	}
}

func TestExecuteSkillInSandboxUsesManifestExecutable(t *testing.T) {
	dir := t.TempDir()
	manifest := SkillManifest{
		Name:       "custom_skill",
		Executable: "runner.py",
	}
	data, _ := json.Marshal(manifest)
	if err := os.WriteFile(filepath.Join(dir, "custom_skill.json"), data, 0o644); err != nil {
		t.Fatalf("write manifest: %v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, "runner.py"), []byte("def custom_skill(value):\n    return {'value': value}\n"), 0o644); err != nil {
		t.Fatalf("write script: %v", err)
	}

	old := executeSkillSandboxCode
	t.Cleanup(func() { executeSkillSandboxCode = old })
	var capturedCode string
	response := `{"exit_code":0,"stdout":"ok"}`
	executeSkillSandboxCode = func(ctx context.Context, code, lang string, libraries []string, timeoutSeconds int, logger *slog.Logger) (string, error) {
		capturedCode = code
		if lang != "python" {
			t.Fatalf("lang = %q, want python", lang)
		}
		return response, nil
	}

	out, err := ExecuteSkillInSandbox(dir, "custom_skill.py", map[string]interface{}{"value": "ok"}, nil, nil, 0, nil, "", "", nil)
	if err != nil {
		t.Fatalf("ExecuteSkillInSandbox failed: %v", err)
	}
	if out != response {
		t.Fatalf("output = %q", out)
	}
	if !strings.Contains(capturedCode, "def custom_skill(value):") {
		t.Fatalf("sandbox code did not use manifest executable content:\n%s", capturedCode)
	}
	for _, response = range []string{`{"exit_code":2,"stderr":"invalid input"}`, `{}`} {
		out, err = ExecuteSkillInSandbox(dir, "custom_skill", nil, nil, nil, 0, nil, "", "", nil)
		if err == nil || out != response {
			t.Fatalf("worker failure lost: %q, %v", out, err)
		}
	}
}

func TestExecuteSkillInSandboxRejectsNonPythonManifestExecutable(t *testing.T) {
	dir := t.TempDir()
	manifest := SkillManifest{
		Name:       "shell_skill",
		Executable: "runner.sh",
	}
	data, _ := json.Marshal(manifest)
	if err := os.WriteFile(filepath.Join(dir, "shell_skill.json"), data, 0o644); err != nil {
		t.Fatalf("write manifest: %v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, "runner.sh"), []byte("#!/bin/sh\necho ok\n"), 0o644); err != nil {
		t.Fatalf("write script: %v", err)
	}

	_, err := ExecuteSkillInSandbox(dir, "shell_skill", nil, nil, nil, 0, nil, "", "", nil)
	if err == nil {
		t.Fatal("expected non-Python sandbox error")
	}
	if !strings.Contains(err.Error(), "supports Python skills only") {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestExtractSkillParameterNames_LegacyFlatMap(t *testing.T) {
	params := map[string]interface{}{"stadt": "Name", "einheit": "Einheit"}
	names := ExtractSkillParameterNames(params)
	want := []string{"einheit", "stadt"}
	if !reflect.DeepEqual(names, want) {
		t.Fatalf("names = %v, want %v", names, want)
	}
}

func TestExtractSkillParameterNames_JSONSchema(t *testing.T) {
	params := map[string]interface{}{
		"type": "object",
		"properties": map[string]interface{}{
			"stadt":   map[string]interface{}{"type": "string"},
			"einheit": map[string]interface{}{"type": "string"},
		},
	}
	names := ExtractSkillParameterNames(params)
	want := []string{"einheit", "stadt"}
	if !reflect.DeepEqual(names, want) {
		t.Fatalf("names = %v, want %v", names, want)
	}
}

func TestBuildSkillCommand_PythonAndShell(t *testing.T) {
	manifest := SkillManifest{Executable: "test.py"}
	cmd := buildSkillCommand(context.Background(), "/tmp", manifest, "/tmp/test.py")
	if cmd.Path == "" {
		t.Fatal("expected python command")
	}

	if runtime.GOOS != "windows" {
		manifest.Executable = "test.sh"
		cmd = buildSkillCommand(context.Background(), "/tmp", manifest, "/tmp/test.sh")
		if cmd.Path == "" {
			t.Fatal("expected bash command for .sh")
		}
	} else {
		manifest.Executable = "test.ps1"
		cmd = buildSkillCommand(context.Background(), "/tmp", manifest, "/tmp/test.ps1")
		if cmd.Path == "" {
			t.Fatal("expected powershell command for .ps1")
		}
	}
}
