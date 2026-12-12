package compiler

import (
	"bytes"
	"context"
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/wasm"
)

func kernelModule(t *testing.T, src string, opts Options) *wasm.Module {
	t.Helper()
	res := BuildWith(context.Background(), project.Single("kernel.bas", src), ir.ProfileRelease, opts)
	if res.Wasm == nil {
		t.Fatalf("build: %v\n%s", res.Diagnostics, src)
	}
	m, err := wasm.Decode(res.Wasm)
	if err != nil {
		t.Fatal(err)
	}
	return m
}

func vectorLocals(m *wasm.Module) bool {
	for _, f := range m.Code {
		for _, l := range f.Locals {
			if l.Type == wasm.V128 {
				return true
			}
		}
	}
	return false
}

func TestArrayLoopSelection(t *testing.T) {
	const tmpl = `Dim a(83) As %s
Dim i, r As Integer
For r = 1 To 20
 For i = 1 To 83
  %s
 Next
Next
Print a(83)
Print i
Print r
`
	off := false
	for _, tc := range []struct {
		name, typ, body string
		vector          bool
	}{
		{"single", "Single", "a(i) = a(i) * CSng(1.125) + CSng(0.125)", true},
		{"square", "Single", "a(i) = a(i) * a(i) - CSng(1.995)", true},
		{"square after add", "Double", "a(i) = (a(i) + 0.1) * (a(i) + 0.1)", true},
		{"neighbor", "Single", "a(i) = a(i) * a(i - 1)", false},
		{"double", "Double", "a(i) = a(i) - 0.25", true},
		{"integer", "Integer", "a(i) = a(i) * 2 + 1", true},
		{"dependent", "Single", "a(i) = a(i - 1) + 1", false},
		{"outer index", "Integer", "a(i) = a(i) + r", false},
		{"mixed indices", "Integer", "a(i) = a(i) + i", false},
		{"extra write", "Integer", "a(i) = a(i) + 1\n  a(0) = i", false},
		{"escaping bounds", "Integer", "a(i) = a(i + 1) + 1", false},
		{"packed", "Byte", "a(i) = CByte(a(i) + 1)", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			src := fmt.Sprintf(tmpl, tc.typ, tc.body)
			if got := vectorLocals(kernelModule(t, src, Options{})); got != tc.vector {
				t.Errorf("vector locals=%v, want %v", got, tc.vector)
			}
			if vectorLocals(kernelModule(t, src, Options{SIMD: &off})) || vectorLocals(kernelModule(t, src, Options{ArrayLoops: &off})) {
				t.Fatal("disabled vectorization emitted SIMD")
			}
		})
	}
}

func TestBulkArrayLoops(t *testing.T) {
	const src = `Dim a(8192), b(8192) As Integer
Dim i As Integer
For i = 3 To 8191
 a(i) = 41
Next
For i = 3 To 8191
 b(i) = a(i)
Next
Print b(3) + b(8191)
Print i
`
	for _, enabled := range []bool{false, true} {
		m := kernelModule(t, src, Options{ArrayLoops: &enabled})
		for _, op := range []uint32{wasm.GCArrayFill, wasm.GCArrayCopy} {
			// Only inspect $main. The string runtime uses array.copy independently.
			found := bytes.Contains(m.Code[0].Body, []byte{wasm.OpPrefixGC, byte(op)})
			if found != enabled {
				t.Errorf("bulk op %d present=%v, want %v", op, found, enabled)
			}
		}
	}
	// The entire span must fit, including the last iteration.
	bad := strings.ReplaceAll(src, "To 8191", "To 8193")
	for _, f := range kernelModule(t, bad, Options{}).Code {
		if bytes.Contains(f.Body, []byte{wasm.OpPrefixGC, byte(wasm.GCArrayFill)}) {
			t.Error("out-of-bounds fill was folded")
		}
	}
}
