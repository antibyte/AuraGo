package lower

import (
	"context"
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/opt"
)

var update = flag.Bool("update", false, "rewrite the IR goldens in testdata/ir")

func readText(t *testing.T, path string) string {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return strings.ReplaceAll(string(b), "\r\n", "\n")
}

// checkGolden compares got with the golden file, or rewrites it under -update.
func checkGolden(t *testing.T, path, got string) {
	t.Helper()
	if *update {
		if err := os.WriteFile(path, []byte(got), 0o644); err != nil {
			t.Fatal(err)
		}
		return
	}
	want := readText(t, path)
	if got == want {
		return
	}
	gl, wl := strings.Split(got, "\n"), strings.Split(want, "\n")
	for i := 0; i < len(gl) || i < len(wl); i++ {
		var g, w string
		if i < len(gl) {
			g = gl[i]
		}
		if i < len(wl) {
			w = wl[i]
		}
		if g != w {
			t.Fatalf("%s differs at line %d (review, then run with -update):\n got %q\nwant %q", filepath.Base(path), i+1, g, w)
		}
	}
}

// TestIRGoldens prints L0 and L1 of every testdata/ir program and checks that both levels run alike.
func TestIRGoldens(t *testing.T) {
	paths, err := filepath.Glob(filepath.Join("..", "testdata", "ir", "*.bas"))
	if err != nil || len(paths) == 0 {
		t.Fatalf("no IR golden programs (%v)", err)
	}
	for _, path := range paths {
		base := strings.TrimSuffix(path, ".bas")
		t.Run(filepath.Base(base), func(t *testing.T) {
			m := compile(t, readText(t, path))
			checkGolden(t, base+".l0.ir", ir.Print(m))
			r0 := interp.Run(context.Background(), m, interp.Options{})
			if err := opt.Run(m, opt.DefaultOptions()); err != nil {
				t.Fatal(err)
			}
			checkGolden(t, base+".l1.ir", ir.Print(m))
			r1 := interp.Run(context.Background(), m, interp.Options{})
			if r0.Stop != interp.StopDone || r1.Stop != r0.Stop || r1.Stdout != r0.Stdout {
				t.Fatalf("L0 %s %q, L1 %s %q (%s)", r0.Stop, r0.Stdout, r1.Stop, r1.Stdout, r1.Internal)
			}
		})
	}
}
