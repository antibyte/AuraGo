package builtins

import (
	"sort"
	"strings"
	"testing"

	"aurago/internal/wasbas/types"
)

const tableOrder = "Len Mid Left Right InStr UCase LCase Trim LTrim RTrim Str Val Chr Asc String Space Replace " +
	"Abs Sgn Int Fix CInt CLng CSng CDbl Sqr Sin Cos Tan Atn Exp Log Rnd Randomize Min Max " +
	"Print Input LineInput InKey Sleep Cls Locate Color Width Timer End Stop " +
	"LBound UBound ReDim Erase Data Read Restore CRLF LF TAB QUOTE"

// rtlibStmt lists the frozen rtlib names used by builtins (Part 0 section 4.9)
// and whether each takes a trailing stmt argument.
var rtlibStmt = map[string]bool{
	"rt_str_mid2": true, "rt_str_mid3": true, "rt_str_left": true, "rt_str_right": true,
	"rt_str_instr2": false, "rt_str_instr3": true, "rt_str_ucase": false, "rt_str_lcase": false,
	"rt_str_trim": false, "rt_str_ltrim": false, "rt_str_rtrim": false, "rt_str_i32": false,
	"rt_str_i64": false, "rt_str_bool": false, "rt_str_chr": true, "rt_str_asc": true,
	"rt_str_string_n": true, "rt_str_string_s": true, "rt_str_space": true, "rt_str_replace": false,
	"rt_sqr": true, "rt_log": true, "rt_rnd": false, "rt_rnd_arg": false,
	"rt_randomize_timer": false, "rt_rnd_seed": false,
}

var hostNames = "print_str print_zone cls locate color width input_line inkey sleep timer slice rt_error end " +
	"math_sin math_cos math_tan math_atan math_exp math_log math_pow fmt_f64 fmt_f32 parse_f64 res_i32 res_f64 res_str"

var intrinsics = "len abs sgn int fix cint clng csng cdbl min max lbound ubound"

func TestTableOrder(t *testing.T) {
	names := make([]string, len(All))
	for i, b := range All {
		names[i] = b.Name
	}
	if got := strings.Join(names, " "); got != tableOrder {
		t.Fatalf("All =\n%s\nwant\n%s", got, tableOrder)
	}
}

func TestLookup(t *testing.T) {
	if Lookup("mid$") == nil || Lookup("mid$") != Lookup("MID") {
		t.Error("Mid$ alias lookup failed")
	}
	if b := Lookup("line input"); b == nil || b.Name != "LineInput" {
		t.Errorf("Line Input lookup = %v", b)
	}
	if b := Lookup("?"); b == nil || b.Name != "Print" {
		t.Errorf("? lookup = %v", b)
	}
	if Lookup("nope") != nil || Lookup("Integer") != nil {
		t.Error("unknown names must give nil")
	}
}

func TestRegistryInvariants(t *testing.T) {
	cats := map[string]bool{"string": true, "math": true, "console": true, "array": true, "data": true, "control": true, "constant": true}
	host := map[string]bool{}
	for _, n := range strings.Fields(hostNames) {
		host["wb."+n] = true
	}
	intr := map[string]bool{}
	for _, n := range strings.Fields(intrinsics) {
		intr[n] = true
	}
	for _, b := range All {
		if b.DocEN == "" || b.Phase != 1 || !cats[b.Category] || len(b.Overloads) == 0 {
			t.Errorf("%s: doc %q phase %d category %q overloads %d", b.Name, b.DocEN, b.Phase, b.Category, len(b.Overloads))
		}
		if (b.Kind == ConstKind) != (b.Const != nil) {
			t.Errorf("%s: Const set iff ConstKind", b.Name)
		}
		for _, o := range b.Overloads {
			switch o.Bind {
			case BindSpecial:
				if b.Kind != SpecialKind || o.Target != b.Name {
					t.Errorf("%s: special binding mismatch", b.Name)
				}
			case BindConst:
				if b.Kind != ConstKind {
					t.Errorf("%s: const binding on non-const", b.Name)
				}
			case BindRtlib:
				want, ok := rtlibStmt[o.Target]
				if !ok || want != o.Stmt {
					t.Errorf("%s: rtlib target %q (stmt %v) is not frozen", b.Name, o.Target, o.Stmt)
				}
			case BindHost:
				if !host[o.Target] {
					t.Errorf("%s: unknown host import %q", b.Name, o.Target)
				}
			case BindIntrinsic:
				if !intr[o.Target] {
					t.Errorf("%s: unknown intrinsic %q", b.Name, o.Target)
				}
			}
			if b.Kind == FuncKind && o.Result == types.TVoid || b.Kind == SubKind && o.Result != types.TVoid {
				t.Errorf("%s: result %v does not fit kind %d", b.Name, o.Result, b.Kind)
			}
			seenOptional := false
			for _, p := range o.Params {
				if p.Optional != (p.Default != nil) {
					t.Errorf("%s: param %s Default iff Optional", b.Name, p.Name)
				}
				if seenOptional && !p.Optional {
					t.Errorf("%s: required param %s after an optional one", b.Name, p.Name)
				}
				seenOptional = seenOptional || p.Optional
				if (p.Type == nil) != p.AnyArray {
					t.Errorf("%s: param %s Type nil iff AnyArray", b.Name, p.Name)
				}
			}
		}
	}
}

func targets(b *Builtin) string {
	parts := make([]string, len(b.Overloads))
	for i, o := range b.Overloads {
		parts[i] = o.Target
	}
	return strings.Join(parts, " ")
}

func TestOverloadDetails(t *testing.T) {
	if got := targets(Lookup("Str")); got != "rt_str_i32 rt_str_i64 wb.fmt_f32 wb.fmt_f64 rt_str_bool" {
		t.Errorf("Str targets = %s", got)
	}
	in := Lookup("InStr")
	if in.Overloads[0].Stmt || !in.Overloads[1].Stmt || len(in.Overloads[1].Params) != 3 {
		t.Error("InStr overloads are wrong")
	}
	loc := Lookup("Locate").Overloads[0]
	if !loc.Stmt || !loc.ErrCode || loc.Bind != BindHost || loc.Params[0].Default.I != -1 || loc.Params[1].Default.I != -1 {
		t.Errorf("Locate = %+v", loc)
	}
	w := Lookup("Width").Overloads[0]
	if w.Params[0].Optional || !w.Params[1].Optional || w.Params[1].Default.I != -1 {
		t.Errorf("Width = %+v", w)
	}
	sl := Lookup("Sleep")
	if !sl.Suspends || sl.Kind != SubKind || sl.Overloads[0].Params[0].Default.I != -1 {
		t.Errorf("Sleep = %+v", sl)
	}
	lb := Lookup("LBound").Overloads[0]
	if !lb.Params[0].AnyArray || lb.Params[0].Type != nil || lb.Params[1].Default.I != 1 || !lb.Stmt || lb.Result != types.TInteger {
		t.Errorf("LBound = %+v", lb)
	}
	ci := Lookup("CInt")
	if len(ci.Overloads) != 5 || ci.Overloads[4].Params[0].Type != types.TBoolean || ci.Overloads[2].Result != types.TInteger {
		t.Errorf("CInt overloads = %d", len(ci.Overloads))
	}
	for _, o := range Lookup("Sgn").Overloads {
		if o.Result != types.TInteger {
			t.Error("Sgn must return Integer for every overload")
		}
	}
	if m := Lookup("Max"); len(m.Overloads) != 4 || m.Overloads[1].Params[1].Type != types.TLong {
		t.Error("Max overloads are wrong")
	}
	if c := Lookup("crlf"); c.Const.S != "\r\n" || c.Const.Type != types.TString {
		t.Errorf("CRLF = %+v", c.Const)
	}
	if q := Lookup("QUOTE"); q.Const.S != "\"" || Lookup("TAB").Const.S != "\t" || Lookup("LF").Const.S != "\n" {
		t.Error("QUOTE/TAB/LF values are wrong")
	}
	if r := Lookup("Randomize"); r.Kind != SubKind || targets(r) != "rt_randomize_timer rt_rnd_seed" {
		t.Errorf("Randomize = %s", targets(r))
	}
}

func TestDollarAliases(t *testing.T) {
	var got []string
	for _, b := range All {
		for _, a := range b.Aliases {
			if strings.HasSuffix(a, "$") {
				got = append(got, a)
			}
		}
	}
	sort.Strings(got)
	want := []string{"Chr$", "InKey$", "LCase$", "LTrim$", "Left$", "Mid$", "RTrim$", "Right$", "Space$", "Str$", "String$", "Trim$", "UCase$"}
	if strings.Join(got, " ") != strings.Join(want, " ") {
		t.Errorf("$ aliases = %v, want %v", got, want)
	}
}
