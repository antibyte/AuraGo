package examples

import (
	"bytes"
	"context"
	"slices"
	"testing"

	"aurago/internal/wasbas/compiler"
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
