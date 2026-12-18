package lower

import (
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/opt"
)

// TestThreadLowering lowers the thread_basic conformance case at L1 and checks the generated
// thread functions; a program without threads gets none of them.
func TestThreadLowering(t *testing.T) {
	src := readText(t, filepath.Join("..", "testdata", "conformance", "thread_basic.bas"))
	m := compile(t, src)
	if err := opt.Run(m, opt.DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	if err := ir.Verify(m); err != nil {
		t.Fatalf("verify: %v", err)
	}
	if m.ParRoot() == nil || m.ParRoot().Name != "$par_root" {
		t.Fatalf("ParRoot = %v, want $par_root", m.ParRoot())
	}
	for _, n := range []string{"$par_dispatch", "$par_start_1", "$par_run_1", "$enc_obj", "$dec_obj"} {
		if m.FuncByName(n) == nil {
			t.Errorf("function %s is missing", n)
		}
	}

	plain := compile(t, readText(t, filepath.Join("..", "testdata", "conformance", "fn_paramarray.bas")))
	if plain.ParRoot() != nil {
		t.Errorf("a program without threads has ParRoot %s", plain.ParRoot().Name)
	}
	for _, f := range plain.Funcs {
		if strings.HasPrefix(f.Name, "$par_") {
			t.Errorf("a program without threads has %s", f.Name)
		}
	}
}
