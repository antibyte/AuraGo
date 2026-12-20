package examples

import (
	"bytes"
	"context"
	"slices"
	"testing"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/wasm"
)

// A generic array test misses changes in inlining or resume lowering that
// leave the showcase running scalar even on a SIMD-capable browser.
func TestPulseRelease(t *testing.T) {
	d, ok := Get("pulse", "en")
	if !ok {
		t.Fatal("pulse missing")
	}
	for _, simd := range []bool{false, true} {
		result := compiler.BuildWith(context.Background(), project.FromFiles(d.Files), ir.ProfileRelease, compiler.Options{SIMD: &simd})
		m, err := wasm.Decode(result.Wasm)
		if err != nil {
			t.Fatalf("SIMD=%v: %v, %v", simd, err, result.Diagnostics)
		}
		hasKernel := false
		for _, f := range m.Code {
			for _, local := range f.Locals {
				if local.Type == wasm.V128 && bytes.Contains(f.Body, []byte{0xfd, 0xe6, 1}) && bytes.Contains(f.Body, []byte{0xfd, 0xe5, 1}) {
					hasKernel = true
				}
			}
		}
		marker := slices.ContainsFunc(m.Exports, func(e wasm.Export) bool { return e.Kind == wasm.ExternGlobal && e.Name == "wb_simd" })
		if hasKernel != simd || marker != simd {
			t.Errorf("SIMD=%v: f32x4.mul/sub=%v marker=%v", simd, hasKernel, marker)
		}
	}
}

// The gallery clock always advances at 60 Hz. Drive the real BASIC controller
// with complete measurement windows so the test is independent of host speed.
func TestPulseAdaptiveLoad(t *testing.T) {
	d, ok := Get("pulse", "en")
	if !ok {
		t.Fatal("pulse missing")
	}
	p := project.FromFiles(d.Files)
	for i, f := range p.Files {
		if f.Path == p.Entry {
			p.Files[i].Text = `Import engine
Import quality

Sub Frames(n As Integer, ms As Integer, drawMs As Integer, expected As String)
    Dim i As Integer
    For i = 1 To n
        MeasureFrame ms, drawMs
    Next
    Dim actual As String = banks & "/" & strands & " " & fps
    If actual <> expected Then Print "Expected " & expected & ", got " & actual
End Sub

SelectLoad 0
Frames 0, 0, 0, "32/128 0"
Frames 10, 30, 25, "32/128 33"
Frames 30, 10, 8, "32/128 100"
Frames 10, 30, 25, "32/128 33"
Frames 10, 30, 25, "8/128 33"
Frames 40, 30, 25, "1/128 33"
Frames 20, 30, 25, "1/70 33"
' A display cap: less work, same frame rate.
Frames 40, 30, 10, "1/70 33"
Dim i As Integer
For i = 1 To 12
    MeasureFrame 16, 15
    MeasureFrame 17, 15
    MeasureFrame 17, 15
Next
Frames 0, 0, 0, "1/70 60"
Frames 200, 30, 25, "1/8 33"
SelectLoad 8
Frames 60, 30, 25, "8/64 33"
SelectLoad 1
Frames 60, 30, 25, "1/64 33"
SelectLoad 0
Frames 30, 20, 18, "16/128 50"
Print "OK"
`
		}
	}
	r := compiler.IR(t.Context(), p, ir.L1, ir.ProfileIDERun)
	if r.Module == nil {
		t.Fatal(r.Diagnostics)
	}
	out := interp.Run(t.Context(), r.Module, interp.Options{MaxSteps: 1_000_000})
	if out.Stop != interp.StopDone || out.ExitCode != 0 || out.Stdout != "OK\n" {
		t.Fatalf("PULSE load probe stopped with %s%s\n%s", out.Stop, runDetail(out), out.Stdout)
	}
}
