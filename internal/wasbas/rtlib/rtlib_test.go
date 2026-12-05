package rtlib

import (
	"testing"

	"aurago/internal/wasbas/ir"
)

var frozen = [][2]string{
	{"rt_str_concat", "ss>s"}, {"rt_str_eq", "ss>i"}, {"rt_str_cmp", "ss>i"}, {"rt_str_mid2", "sii>s"},
	{"rt_str_mid3", "siii>s"}, {"rt_str_left", "sii>s"}, {"rt_str_right", "sii>s"}, {"rt_str_instr2", "ss>i"},
	{"rt_str_instr3", "issi>i"}, {"rt_str_ucase", "s>s"}, {"rt_str_lcase", "s>s"}, {"rt_str_trim", "s>s"},
	{"rt_str_ltrim", "s>s"}, {"rt_str_rtrim", "s>s"}, {"rt_str_chr", "ii>s"}, {"rt_str_asc", "si>i"},
	{"rt_str_string_n", "iii>s"}, {"rt_str_string_s", "isi>s"}, {"rt_str_space", "ii>s"}, {"rt_str_replace", "sss>s"},
	{"rt_str_i32", "i>s"}, {"rt_str_i64", "l>s"}, {"rt_str_bool", "i>s"}, {"rt_str_print_num", "s>s"},
	{"rt_input_field", "si>s"}, {"rt_rnd", ">d"}, {"rt_rnd_arg", "d>d"}, {"rt_rnd_seed", "d>"},
	{"rt_randomize_timer", ">"}, {"rt_pow", "dd>d"}, {"rt_sqr", "di>d"}, {"rt_log", "di>d"},
	{"rt_read_num", "i>d"}, {"rt_read_str", "i>s"}, {"rt_restore", "i>"},
}

func moduleWith(names ...string) *ir.Module {
	m := ir.NewModule("rt")
	m.NewFunc("$main", ir.FuncMain, nil, nil).Entry().SetReturn()
	for _, n := range names {
		Require(m, n)
	}
	return m
}

func sameTypes(a, b []ir.Type) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if !a[i].Equal(b[i]) {
			return false
		}
	}
	return true
}

func TestEveryFunctionVerifies(t *testing.T) {
	for _, name := range Names() {
		m := moduleWith(name)
		if err := ir.Verify(m); err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		f := m.FuncByName("$" + name)
		if f == nil || f.Kind != ir.FuncRtlib {
			t.Errorf("%s: function missing or wrong kind", name)
		}
		for _, fn := range m.Funcs {
			for _, b := range fn.Blocks {
				for _, v := range b.Values {
					if v.Op == ir.OpStmtMark {
						t.Errorf("%s: %s contains a stmt op (P0-30)", name, fn.Name)
					}
				}
			}
		}
	}
}

func TestFrozenSignatures(t *testing.T) {
	registered := map[string]bool{}
	for _, n := range Names() {
		registered[n] = true
	}
	for _, e := range frozen {
		name, sig := e[0], e[1]
		if !registered[name] {
			t.Errorf("%s is not registered", name)
			continue
		}
		m := moduleWith(name)
		f := m.FuncByName("$" + name)
		wp, wr := parseSig(m, sig)
		if !sameTypes(f.Params, wp) || !sameTypes(f.Results, wr) {
			t.Errorf("%s: signature (%v) -> (%v), want %s", name, f.Params, f.Results, sig)
		}
	}
	for _, internal := range []string{"rt_str_instr_at", "rt_rng_next", "rt_arr_dim", "rt_arr_mul"} {
		if !registered[internal] {
			t.Errorf("internal helper %s is not registered", internal)
		}
	}
}

func TestGlobalsAndImports(t *testing.T) {
	m := moduleWith("rt_rnd_arg", "rt_randomize_timer", "rt_read_num", "rt_read_str", "rt_restore", "rt_log", "rt_pow")
	want := map[string]string{"$rt_rng0": "i32", "$rt_rng1": "i32", "$rt_rng2": "i32", "$rt_rng3": "i32", "$rt_rnd_last": "f64", "$rt_data_kind": "ref $data_i32", "$rt_data_num": "ref $data_f64", "$rt_data_str": "ref $data_str", "$rt_data_pos": "i32"}
	got := map[string]string{}
	for _, g := range m.Globals {
		got[g.Name] = g.Type.String()
	}
	for name, ty := range want {
		if got[name] != ty {
			t.Errorf("global %s = %q, want %q", name, got[name], ty)
		}
	}
	hosts := map[string]bool{}
	for _, h := range m.Hosts {
		hosts[h.FullName()] = true
	}
	for _, h := range []string{"wb.timer", "wb.math_log", "wb.math_pow"} {
		if !hosts[h] {
			t.Errorf("import %s missing", h)
		}
	}
	kind, num, str, pos := DataGlobals(m)
	if kind.Name != "$rt_data_kind" || num.Name != "$rt_data_num" || str.Name != "$rt_data_str" || pos.Name != "$rt_data_pos" {
		t.Error("DataGlobals must return the existing globals")
	}
	if err := ir.Verify(m); err != nil {
		t.Fatal(err)
	}
}

func TestRequireIdempotentAndUnknown(t *testing.T) {
	m := moduleWith()
	a := Require(m, "rt_str_replace")
	if Require(m, "rt_str_replace") != a {
		t.Fatal("Require must return the existing function")
	}
	n := 0
	for _, f := range m.Funcs {
		if f.Name == "$rt_str_instr_at" {
			n++
		}
	}
	if n != 1 {
		t.Fatalf("dependency $rt_str_instr_at added %d times", n)
	}
	defer func() {
		if recover() == nil {
			t.Error("Require of an unknown name must panic")
		}
	}()
	Require(m, "rt_nope")
}
