package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type jsonDiag struct {
	Code string
	File string
}

type jsonDecl struct {
	Name string
	Kind string
}

type checkOutput struct {
	Diagnostics []jsonDiag
	Index       struct{ Decls []jsonDecl }
}

func runCLI(t *testing.T, args ...string) (int, string, string) {
	t.Helper()
	var stdout, stderr bytes.Buffer
	code := run(args, &stdout, &stderr)
	return code, stdout.String(), stderr.String()
}

func writeFile(t *testing.T, path, text string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

func program(t *testing.T, src string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "prog.bas")
	writeFile(t, path, src)
	return path
}

func TestUsageErrors(t *testing.T) {
	if code, _, _ := runCLI(t); code != 2 {
		t.Fatalf("no args: exit %d, want 2", code)
	}
	if code, _, stderr := runCLI(t, "frobnicate"); code != 2 || !strings.Contains(stderr, "unknown command") {
		t.Fatalf("unknown command: exit %d stderr %q", code, stderr)
	}
	if code, _, _ := runCLI(t, "check"); code != 2 {
		t.Fatalf("check without PATH: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "check", filepath.Join(t.TempDir(), "missing.bas")); code != 2 {
		t.Fatalf("check of a missing file: exit %d, want 2", code)
	}
}

func TestCheckText(t *testing.T) {
	code, stdout, _ := runCLI(t, "check", program(t, "Print x\n"))
	if code != 1 || !strings.Contains(stdout, "WB2001") || !strings.Contains(stdout, "prog.bas:1:") {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
	if code, stdout, _ := runCLI(t, "check", program(t, "Print 1\n")); code != 0 || stdout != "" {
		t.Fatalf("clean program: exit %d stdout %q", code, stdout)
	}
}

func TestCheckJSON(t *testing.T) {
	code, stdout, _ := runCLI(t, "check", "--json", program(t, "Dim a As Integer\na = 1\nPrint a\n"))
	if code != 0 || !strings.Contains(stdout, "\"diagnostics\":[]") {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
	var got checkOutput
	if err := json.Unmarshal([]byte(stdout), &got); err != nil {
		t.Fatal(err)
	}
	found := false
	for _, d := range got.Index.Decls {
		found = found || (d.Name == "a" && d.Kind == "variable")
	}
	if !found {
		t.Fatalf("index has no variable a: %+v", got.Index.Decls)
	}
	code, stdout, _ = runCLI(t, "check", program(t, "Print x\n"), "--json")
	if code != 1 {
		t.Fatalf("errors: exit %d", code)
	}
	got = checkOutput{}
	if err := json.Unmarshal([]byte(stdout), &got); err != nil {
		t.Fatal(err)
	}
	if len(got.Diagnostics) == 0 || got.Diagnostics[0].Code != "WB2001" || got.Diagnostics[0].File != "prog.bas" {
		t.Fatalf("diagnostics %+v", got.Diagnostics)
	}
}

func TestDumpTokensAndAST(t *testing.T) {
	path := program(t, "Print 1\n")
	code, stdout, _ := runCLI(t, "dump", "--tokens", path)
	if code != 0 || !strings.Contains(stdout, "1:7 INT \"1\"") {
		t.Fatalf("tokens: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "dump", path)
	if code != 0 || !strings.Contains(stdout, "PrintStmt") {
		t.Fatalf("ast: exit %d stdout %q", code, stdout)
	}
	if code, _, _ := runCLI(t, "dump", "--tokens", "--ast", path); code != 2 {
		t.Fatalf("--tokens --ast: exit %d, want 2", code)
	}
	code, _, stderr := runCLI(t, "dump", program(t, "Print (1\n"))
	if code != 1 || stderr == "" {
		t.Fatalf("parse error: exit %d stderr %q", code, stderr)
	}
}

func TestIRLevelsAndFunc(t *testing.T) {
	path := program(t, "Print 1 + 2\n")
	code, stdout, _ := runCLI(t, "ir", "--level", "0", path)
	if code != 0 || !strings.HasPrefix(stdout, "module ") || !strings.Contains(stdout, "level=L0") {
		t.Fatalf("L0: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "ir", "--level", "2", "--profile", "release", path)
	if code != 0 || !strings.Contains(stdout, "level=L2 profile=release") {
		t.Fatalf("L2: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "ir", "--func", "$main", path)
	if code != 0 || !strings.Contains(stdout, "func @$main(") {
		t.Fatalf("--func: exit %d stdout %q", code, stdout)
	}
	if code, _, _ := runCLI(t, "ir", "--func", "Nope", path); code != 2 {
		t.Fatalf("unknown func: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "ir", "--level", "3", path); code != 2 {
		t.Fatalf("bad level: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "ir", program(t, "Print x\n")); code != 1 {
		t.Fatalf("compile error: exit %d, want 1", code)
	}
}
