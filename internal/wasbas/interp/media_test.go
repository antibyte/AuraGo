package interp

import (
	"context"
	"testing"
)

// TestRGBIntrinsic checks RGB at L0 and L1: an inline i32 expression, no host call.
func TestRGBIntrinsic(t *testing.T) {
	for _, optimize := range []bool{false, true} {
		m := buildProgram(t, "Print RGB(1, 2, 3); RGB(255, 255, 255); RGB(256, -1, 0)\n", optimize)
		r := Run(context.Background(), m, Options{})
		if r.Stop != StopDone || r.Stdout != " 66051 16777215 65280\n" {
			t.Fatalf("opt=%v: stop %s stdout %q error %+v internal %q", optimize, r.Stop, r.Stdout, r.Error, r.Internal)
		}
		for _, h := range m.Hosts {
			if h.Module != "wb" {
				t.Errorf("opt=%v: RGB called the host import %s", optimize, h.FullName())
			}
		}
	}
}
