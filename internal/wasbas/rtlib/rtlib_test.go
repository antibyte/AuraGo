package rtlib

import (
	"context"
	"math"
	"math/bits"
	"strings"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/numfmt"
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

// prog builds a $main that calls rtlib functions and prints their results.
type prog struct {
	m *ir.Module
	b *ir.Block
}

func newProg() *prog {
	m := ir.NewModule("rt")
	m.AddFile("t.bas")
	m.AddStmt(ir.StmtInfo{File: 0, Line: 7, Col: 3, EndLine: 7, EndCol: 9})
	return &prog{m: m, b: m.NewFunc("$main", ir.FuncMain, nil, nil).Entry()}
}

func (p *prog) str(s string) *ir.Value {
	v := p.b.NewValue(ir.OpConstStr, ir.Ref(p.m.StrType()))
	v.AuxInt = int64(p.m.AddString(host.UTF16(s)))
	return v
}

func (p *prog) i32(n int64) *ir.Value {
	v := p.b.NewValue(ir.OpConstI32, ir.I32)
	v.AuxInt = n
	return v
}

func (p *prog) i64(n int64) *ir.Value {
	v := p.b.NewValue(ir.OpConstI64, ir.I64)
	v.AuxInt = n
	return v
}

func (p *prog) f64(x float64) *ir.Value {
	v := p.b.NewValue(ir.OpConstF64, ir.F64)
	v.AuxF = x
	return v
}

func (p *prog) call(name string, args ...*ir.Value) *ir.Value {
	f := Require(p.m, name)
	t := ir.Void
	if len(f.Results) == 1 {
		t = f.Results[0]
	}
	v := p.b.NewValue(ir.OpCall, t, args...)
	v.Func = f
	return v
}

func (p *prog) imp(name string, args ...*ir.Value) *ir.Value {
	h := host.Use(p.m, name)
	t := ir.Void
	if len(h.Results) == 1 {
		t = h.Results[0]
	}
	v := p.b.NewValue(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = h.FullName()
	return v
}

// out prints v and a "|": strings as they are, i32 through rt_str_i32, f64 through wb.fmt_f64.
func (p *prog) out(v *ir.Value) {
	switch v.Type.Kind {
	case ir.KI32:
		v = p.call("rt_str_i32", v)
	case ir.KF64:
		v = p.imp("wb.fmt_f64", v)
	}
	p.imp("wb.print_str", v)
	p.imp("wb.print_str", p.str("|"))
}

func (p *prog) run(t *testing.T, o interp.Options) interp.Result {
	t.Helper()
	if p.b.Term.Kind == ir.TermNone {
		p.b.SetReturn()
	}
	if err := ir.Verify(p.m); err != nil {
		t.Fatalf("verify: %v", err)
	}
	return interp.Run(context.Background(), p.m, o)
}

func expectDone(t *testing.T, r interp.Result, want []string) {
	t.Helper()
	if r.Stop != interp.StopDone {
		t.Fatalf("stop %s: error %+v internal %q", r.Stop, r.Error, r.Internal)
	}
	if w := strings.Join(want, "|") + "|"; r.Stdout != w {
		t.Fatalf("stdout\n got %q\nwant %q", r.Stdout, w)
	}
}

func TestStringFunctionsRun(t *testing.T) {
	p := newProg()
	s, i := p.str, p.i32
	st := i(0)
	var want []string
	add := func(v *ir.Value, w string) {
		p.out(v)
		want = append(want, w)
	}
	add(p.call("rt_str_concat", s("ab"), s("cd")), "abcd")
	add(p.call("rt_str_mid3", s("Hello"), i(2), i(3), st), "ell")
	add(p.call("rt_str_mid2", s("Hello"), i(9), st), "")
	add(p.call("rt_str_left", s("abc"), i(5), st), "abc")
	add(p.call("rt_str_right", s("abcdef"), i(2), st), "ef")
	add(p.call("rt_str_instr2", s("abcabc"), s("ca")), "3")
	add(p.call("rt_str_instr3", i(4), s("abcabc"), s("bc"), st), "5")
	add(p.call("rt_str_ucase", s("aä z")), "AÄ Z")
	add(p.call("rt_str_lcase", s("ÀB")), "àb")
	add(p.call("rt_str_trim", s("  x y  ")), "x y")
	add(p.call("rt_str_ltrim", s("  x ")), "x ")
	add(p.call("rt_str_rtrim", s(" x  ")), " x")
	add(p.call("rt_str_chr", i(65), st), "A")
	add(p.call("rt_str_asc", s("a"), st), "97")
	add(p.call("rt_str_string_n", i(3), i(42), st), "***")
	add(p.call("rt_str_string_s", i(2), s("xy"), st), "xx")
	add(p.call("rt_str_space", i(2), st), "  ")
	add(p.call("rt_str_replace", s("aaa"), s("aa"), s("b")), "ba")
	add(p.call("rt_str_replace", s("abc"), s(""), s("x")), "abc")
	add(p.call("rt_str_eq", s("ab"), s("ab")), "1")
	same := s("xyz")
	add(p.call("rt_str_eq", same, same), "1")
	add(p.call("rt_str_eq", s("xyz"), s("xyw")), "0")
	add(p.call("rt_str_eq", s("xy"), s("xyz")), "0")
	add(p.call("rt_str_eq", s(""), s("")), "1")
	add(p.call("rt_str_code_or", s("abc"), i(2), st), "98")
	add(p.call("rt_str_code_or", s("abc"), i(4), st), "-1")
	add(p.call("rt_str_cmp", s("a"), s("b")), "-1")
	add(p.call("rt_str_cmp", s("b"), s("ab")), "1")
	add(i(-42), "-42")
	add(p.call("rt_str_i64", p.i64(math.MinInt64)), "-9223372036854775808")
	add(p.call("rt_str_bool", i(-1)), "True")
	add(p.call("rt_str_bool", i(0)), "False")
	add(p.call("rt_str_print_num", s("5")), " 5")
	add(p.call("rt_str_print_num", s("-5")), "-5")
	line := s(` a ,"b,c",7`)
	for k, w := range []string{"a", "b,c", "7", ""} {
		add(p.call("rt_input_field", line, i(int64(k))), w)
	}
	expectDone(t, p.run(t, interp.Options{}), want)
}

// refRnd is the exact RNG of Part 0 §4.9 (splitmix64 seeding, xoshiro128**).
func refRnd(seed float64, n int) []float64 {
	z := math.Float64bits(seed)
	split := func() uint64 {
		z += 0x9E3779B97F4A7C15
		r := z
		r = (r ^ (r >> 30)) * 0xBF58476D1CE4E5B9
		r = (r ^ (r >> 27)) * 0x94D049BB133111EB
		return r ^ (r >> 31)
	}
	a, b := split(), split()
	s := [4]uint32{uint32(a), uint32(a >> 32), uint32(b), uint32(b >> 32)}
	if s == [4]uint32{} {
		s[0] = 1
	}
	out := make([]float64, n)
	for i := range out {
		res := bits.RotateLeft32(s[1]*5, 7) * 9
		t := s[1] << 9
		s[2] ^= s[0]
		s[3] ^= s[1]
		s[1] ^= s[2]
		s[0] ^= s[3]
		s[2] ^= t
		s[3] = bits.RotateLeft32(s[3], 11)
		out[i] = float64(res) * (1.0 / 4294967296.0)
	}
	return out
}

func TestNumbersAndRNGRun(t *testing.T) {
	p := newProg()
	f, st := p.f64, p.i32(0)
	want := []string{"1024", "0.25", "1.4142135623730951", "4", "0"}
	p.out(p.call("rt_pow", f(2), f(10)))
	p.out(p.call("rt_pow", f(2), f(-2)))
	p.out(p.call("rt_pow", f(2), f(0.5)))
	p.out(p.call("rt_sqr", f(16), st))
	p.out(p.call("rt_log", f(1), st))
	p.call("rt_rnd_seed", f(0))
	ref := refRnd(0, 3)
	for _, x := range ref {
		p.out(p.call("rt_rnd"))
		want = append(want, numfmt.FormatDouble(x))
	}
	p.out(p.call("rt_rnd_arg", f(0)))
	want = append(want, numfmt.FormatDouble(ref[2]))
	p.out(p.call("rt_rnd_arg", f(-3)))
	want = append(want, numfmt.FormatDouble(refRnd(-3, 1)[0]))
	expectDone(t, p.run(t, interp.Options{}), want)
}

func TestRaisingFunctionsRun(t *testing.T) {
	cases := []struct {
		name  string
		build func(p *prog)
	}{
		{"mid2 start 0", func(p *prog) { p.call("rt_str_mid2", p.str("abc"), p.i32(0), p.i32(0)) }},
		{"chr range", func(p *prog) { p.call("rt_str_chr", p.i32(70000), p.i32(0)) }},
		{"asc empty", func(p *prog) { p.call("rt_str_asc", p.str(""), p.i32(0)) }},
		{"space negative", func(p *prog) { p.call("rt_str_space", p.i32(-1), p.i32(0)) }},
		{"sqr negative", func(p *prog) { p.call("rt_sqr", p.f64(-1), p.i32(0)) }},
		{"log zero", func(p *prog) { p.call("rt_log", p.f64(0), p.i32(0)) }},
	}
	for _, c := range cases {
		p := newProg()
		p.out(p.str("before"))
		c.build(p)
		p.out(p.str("after"))
		r := p.run(t, interp.Options{})
		e := r.Error
		if r.Stop != interp.StopError || e == nil || e.Number != 5 || e.Stmt != 0 || e.Line != 7 || e.Col != 3 || e.Message != "Illegal function call" || r.Stdout != "before|" {
			t.Errorf("%s: stop %s error %+v stdout %q", c.name, r.Stop, e, r.Stdout)
		}
	}
}

func TestEndInputAndLimitsRun(t *testing.T) {
	p := newProg()
	p.out(p.str("x"))
	p.imp("wb.end", p.i32(3))
	p.b.SetUnreachable()
	r := p.run(t, interp.Options{})
	if r.Stop != interp.StopDone || r.ExitCode != 3 || r.Stdout != "x|" || r.Screen != "x|\n" || r.ScreenTouched || r.Commands["wb.end"] != 1 || r.Commands["wb.print_str"] != 2 || r.Steps == 0 {
		t.Fatalf("end: %+v", r)
	}
	p = newProg()
	p.out(p.imp("wb.input_line"))
	p.out(p.imp("wb.input_line"))
	r = p.run(t, interp.Options{Stdin: []string{"hi"}})
	if r.Stop != interp.StopInputExhausted || r.Stdout != "hi\nhi|" {
		t.Fatalf("input: stop %s stdout %q", r.Stop, r.Stdout)
	}
	p = newProg()
	p.out(p.str("abcd"))
	r = p.run(t, interp.Options{MaxOutput: 3})
	if r.Stop != interp.StopOutputLimit || r.Stdout != "" {
		t.Fatalf("output limit: stop %s stdout %q", r.Stop, r.Stdout)
	}
	p = newProg()
	p.imp("wb.sleep", p.i32(1500))
	p.out(p.imp("wb.timer"))
	r = p.run(t, interp.Options{StartMs: 500})
	if r.Stop != interp.StopDone || r.Stdout != "2|" || r.VirtualMs != 2000 {
		t.Fatalf("clock: stop %s stdout %q virtual %d", r.Stop, r.Stdout, r.VirtualMs)
	}
}

func TestBlobRoundTrip(t *testing.T) {
	p := newProg()
	i := p.i32
	var want []string
	add := func(v *ir.Value, w string) {
		p.out(v)
		want = append(want, w)
	}
	same := func(op ir.Op, a, b *ir.Value) *ir.Value { return p.b.NewValue(op, ir.I32, a, b) }
	lone := p.b.NewValue(ir.OpConstStr, ir.Ref(p.m.StrType()))
	lone.AuxInt = int64(p.m.AddString([]uint16{0xD800, 'x'}))
	empty := p.str("")

	sb := p.call("rt_sb_new", empty)
	p.call("rt_sb_add_i32", sb, i(-2))
	p.call("rt_sb_add_i64", sb, p.i64(math.MinInt64))
	p.call("rt_sb_add_i64", sb, p.i64(math.MaxInt64))
	p.call("rt_sb_add_i32", sb, i(2))
	p.call("rt_sb_add", sb, lone)
	p.call("rt_sb_add_i32", sb, i(0))
	p.call("rt_sb_add", sb, empty)
	add(p.call("rt_sb_room", sb, i(10)), "1")
	add(p.call("rt_sb_room", sb, i(MaxLen)), "0")
	blob := p.call("rt_sb_str", sb)

	rd := p.call("rt_rd_new", blob, i(0))
	add(p.call("rt_rd_i32", rd), "-2")
	add(p.call("rt_rd_pos", rd), "2")
	add(p.call("rt_str_i64", p.call("rt_rd_i64", rd)), "-9223372036854775808")
	add(p.call("rt_rd_pos", rd), "6")
	add(p.call("rt_str_i64", p.call("rt_rd_i64", rd)), "9223372036854775807")
	add(p.call("rt_rd_pos", rd), "10")
	got := p.call("rt_rd_str", rd)
	add(p.call("rt_str_eq", got, lone), "1")
	add(p.call("rt_rd_pos", rd), "14")
	add(p.call("rt_rd_str", rd), "")
	add(p.call("rt_rd_pos", rd), "16")

	f1, f2 := p.call("rt_rnd_fork", i(1)), p.call("rt_rnd_fork", i(2))
	add(same(ir.OpNe, f1, f2), "1")
	add(same(ir.OpEq, f1, p.call("rt_rnd_fork", i(1))), "1")
	p.call("rt_rnd_set", p.i64(12345))
	d1 := p.call("rt_rnd")
	p.call("rt_rnd_set", p.i64(12345))
	d2 := p.call("rt_rnd")
	add(same(ir.OpEq, d1, d2), "1")
	expectDone(t, p.run(t, interp.Options{}), want)
}
