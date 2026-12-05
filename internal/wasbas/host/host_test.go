package host

import (
	"testing"

	"aurago/internal/wasbas/ir"
)

func TestRegistryTable(t *testing.T) {
	want := []string{"print_str", "print_zone", "cls", "locate", "color", "width", "input_line", "inkey", "sleep", "timer", "slice", "rt_error", "end", "math_sin", "math_cos", "math_tan", "math_atan", "math_exp", "math_log", "math_pow", "fmt_f64", "fmt_f32", "parse_f64", "res_i32", "res_f64", "res_str"}
	if len(Registry) != len(want) {
		t.Fatalf("Registry has %d rows, want %d", len(Registry), len(want))
	}
	for i, imp := range Registry {
		if imp.Module != "wb" || imp.Name != want[i] || imp.Phase != 1 || imp.Doc == "" {
			t.Errorf("row %d = %+v", i+1, imp)
		}
		errc := i == 3 || i == 4 || i == 5
		noret := i == 11 || i == 12
		susp := i == 6 || i == 8 || i == 10
		if imp.ErrCode != errc || imp.NoReturn != noret || imp.Suspends != susp {
			t.Errorf("row %d (%s): flags ErrCode=%v NoReturn=%v Suspends=%v", i+1, imp.Name, imp.ErrCode, imp.NoReturn, imp.Suspends)
		}
		if (i <= 7) != (imp.JSFile == "console.js") || (i > 7 && imp.JSFile != "core.js") {
			t.Errorf("row %d (%s): JSFile %q", i+1, imp.Name, imp.JSFile)
		}
		if (imp.Fetch != "") != (i == 6) {
			t.Errorf("row %d (%s): Fetch %q", i+1, imp.Name, imp.Fetch)
		}
	}
	if Registry[6].Fetch != "res_str" || len(Registry[6].Results) != 1 || Registry[6].Results[0] != VStr {
		t.Error("input_line must return VStr through res_str")
	}
	if len(Registry[19].Params) != 2 || Registry[22].Params[0] != VStr || Registry[21].Params[0] != VF32 {
		t.Error("math_pow/parse_f64/fmt_f32 signatures")
	}
}

func TestLookupAndUse(t *testing.T) {
	imp, ok := Lookup("wb.input_line")
	if !ok || !imp.Suspends {
		t.Fatal("Lookup(wb.input_line)")
	}
	if _, ok := Lookup("wb.nope"); ok {
		t.Fatal("Lookup must reject unknown names")
	}
	m := ir.NewModule("t")
	h := Use(m, "wb.parse_f64")
	if h.Index != 0 || h.Registry != 22 || len(h.Params) != 1 || !h.Params[0].Equal(ir.Ref(m.StrType())) || !h.Results[0].Equal(ir.F64) || h.FullName() != "wb.parse_f64" {
		t.Fatalf("Use(parse_f64) = %+v", h)
	}
	if Use(m, "wb.parse_f64") != h || len(m.Hosts) != 1 {
		t.Fatal("Use must reuse an existing import")
	}
	l := Use(m, "wb.locate")
	if l.Index != 1 || !l.ErrCode || len(l.Params) != 2 || !l.Results[0].Equal(ir.I32) {
		t.Fatalf("Use(locate) = %+v", l)
	}
	in := Use(m, "wb.input_line")
	if !in.Suspends || in.Fetch != "res_str" {
		t.Fatalf("Use(input_line) = %+v", in)
	}
	defer func() {
		if recover() == nil {
			t.Error("Use of an unknown import must panic")
		}
	}()
	Use(m, "wb.nope")
}
