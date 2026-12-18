package codegen

import (
	"reflect"
	"testing"

	"aurago/internal/wasbas/ir"
)

// parRootModule has $main and a FuncGen $par_root that calls the suspending wb.sleep.
func parRootModule() (*ir.Module, *ir.Func) {
	m := ir.NewModule("par")
	m.Level = ir.L2
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	main.Entry().SetReturn()
	root := m.NewFunc("$par_root", ir.FuncGen, nil, nil)
	b := root.Entry()
	hostCall(m, b, "wb.sleep", ir.Void, b.NewValue(ir.OpConstI32, ir.I32))
	b.SetReturn()
	return m, root
}

func TestParRootExports(t *testing.T) {
	base := []string{"memory", "wb_abi_version", "wb_main", "wb_resume", "wb_set_fuel", "wb_stop", "wb_str_out", "wb_str_in"}

	m, root := parRootModule()
	g, _ := buildStub(t, m)
	if got := g.exportNames(); !reflect.DeepEqual(got, base) {
		t.Errorf("without a root: exports = %v, want %v", got, base)
	}

	m, root = parRootModule()
	m.SetParRoot(root)
	g, _ = buildStub(t, m)
	want := append(append([]string(nil), base...), "wb_par_worker", "wb_par_resume")
	if got := g.exportNames(); !reflect.DeepEqual(got, want) {
		t.Errorf("with a root: exports = %v, want %v", got, want)
	}

	m, root = parRootModule()
	m.QBFlush = m.NewFunc("$qb_flush", ir.FuncGen, nil, nil)
	m.QBFlush.Entry().SetReturn()
	m.SetParRoot(root)
	g, _ = buildStub(t, m)
	want = append(append([]string(nil), base...), "wb_qb_flush", "wb_par_worker", "wb_par_resume")
	if got := g.exportNames(); !reflect.DeepEqual(got, want) {
		t.Errorf("with flush and root: exports = %v, want %v", got, want)
	}

	defer func() {
		if recover() == nil {
			t.Error("SetParRoot accepted a function outside m.Funcs")
		}
	}()
	m2, _ := parRootModule()
	m2.SetParRoot(&ir.Func{Name: "stray"})
}
