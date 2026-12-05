package service

import (
	"context"
	"testing"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

const (
	modMain = "Import A\nImport B\nPrint \"main\"\nA.Hello\nB.Hello 2\nPrint A.Twice(21)\nA.Boom 0\n"
	modA    = "Private ready As Integer = Note(\"A\")\nPublic Function Note(tag As String) As Integer\n  Print \"init \" & tag\n  Return 1\nEnd Function\n" +
		"Public Function Twice(n As Integer) As Integer\n  Return n * 2 * ready\nEnd Function\n" +
		"Public Sub Hello\n  Print \"hello from A\"\nEnd Sub\n" +
		"Public Sub Boom(d As Integer)\n  Print 10 \x5c d\nEnd Sub\n"
	modB = "Import A\nPrivate ready As Integer = A.Note(\"B\")\nPublic Sub Hello(n As Integer)\n  Print \"hello from B\"; n; A.Twice(n); ready\nEnd Sub\n"
)

// TestModulesRun runs a three-module project: initializers print in import order
// (A, B, main), qualified calls work at L1 and L2, every profile builds, and a
// runtime error inside module A reports its own file and line.
func TestModulesRun(t *testing.T) {
	p, err := Project([]File{{Path: "src/main.bas", Text: modMain}, {Path: "src/a.bas", Text: modA}, {Path: "src/b.bas", Text: modB}}, "")
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	const wantOut = "init A\ninit B\nmain\nhello from A\nhello from B 2 4 1\n 42\n"
	r := Run(ctx, p, RunOptions{})
	want := RunError{Number: 11, Message: "Division by zero", File: "src/a.bas", Line: 13, Col: 3}
	if r.Status != "error" || r.Stdout != wantOut || r.Error == nil || *r.Error != want {
		t.Fatalf("L1 run = %q %q, error %+v, diagnostics %+v", r.Status, r.Stdout, r.Error, r.Diagnostics)
	}
	res := compiler.IR(ctx, p, ir.L2, ir.ProfileNone)
	if res.Module == nil {
		t.Fatalf("L2 compile failed: %v", res.Diagnostics)
	}
	l2 := interp.Run(ctx, res.Module, RunOptions{}.interpOptions())
	if l2.Stdout != wantOut || l2.Error == nil || l2.Error.Number != 11 {
		t.Fatalf("L2 run = %q, error %+v", l2.Stdout, l2.Error)
	}
	for _, profile := range []ir.Profile{ir.ProfileDebug, ir.ProfileIDERun, ir.ProfileRelease} {
		if b := compiler.Build(ctx, p, profile); b.Wasm == nil || diag.HasErrors(b.Diagnostics) {
			t.Errorf("build %v failed: %v", profile, b.Diagnostics)
		}
	}
}
