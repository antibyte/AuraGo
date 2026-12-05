package host

import (
	"strings"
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

func TestMachineStreamAndZones(t *testing.T) {
	m := NewMachine(MachineOptions{})
	for _, err := range []error{m.Print(UTF16("ab")), m.PrintZone(), m.Print(UTF16("c\n")), m.Print([]uint16{0xD800, 'x'})} {
		if err != nil {
			t.Fatal(err)
		}
	}
	want := "ab" + strings.Repeat(" ", 12) + "c\n" + string(rune(0xFFFD)) + "x"
	if got := m.Stdout(); got != want {
		t.Fatalf("Stdout = %q, want %q", got, want)
	}
	if got := m.Screen.Render(); got != want+"\n" {
		t.Fatalf("Render = %q", got)
	}
	if m.Touched {
		t.Fatal("printing must not set Touched")
	}
}

func TestMachineScreenOps(t *testing.T) {
	m := NewMachine(MachineOptions{})
	s := m.Screen
	if rc := m.Locate(3, 5); rc != 0 || s.Row != 3 || s.Col != 5 {
		t.Fatalf("Locate(3,5) = %d at %d,%d", rc, s.Row, s.Col)
	}
	if rc := m.Locate(26, -1); rc != 5 || s.Row != 3 || s.Col != 5 {
		t.Fatalf("Locate(26,-1) = %d at %d,%d", rc, s.Row, s.Col)
	}
	if rc := m.Locate(-1, 80); rc != 0 || s.Row != 3 || s.Col != 80 {
		t.Fatalf("Locate(-1,80) = %d at %d,%d", rc, s.Row, s.Col)
	}
	if rc := m.Color(16, 0); rc != 5 || s.FG != 7 {
		t.Fatalf("Color(16,0) = %d fg %d", rc, s.FG)
	}
	if rc := m.Color(15, -1); rc != 0 || s.FG != 15 || s.BG != 0 {
		t.Fatalf("Color(15,-1) = %d fg %d bg %d", rc, s.FG, s.BG)
	}
	if rc := m.Width(60, -1); rc != 5 || s.W != 80 {
		t.Fatalf("Width(60) = %d w %d", rc, s.W)
	}
	if rc := m.Width(40, -1); rc != 0 || s.W != 40 || s.H != 25 || s.Row != 1 || s.Col != 1 {
		t.Fatalf("Width(40) = %d: %dx%d at %d,%d", rc, s.W, s.H, s.Row, s.Col)
	}
	if rc := m.Width(80, 43); rc != 0 || s.W != 80 || s.H != 43 {
		t.Fatalf("Width(80,43) = %d: %dx%d", rc, s.W, s.H)
	}
	if rc := m.Width(80, 30); rc != 5 || s.H != 43 {
		t.Fatalf("Width(80,30) = %d", rc)
	}
	if err := m.Print(UTF16("x")); err != nil {
		t.Fatal(err)
	}
	m.Cls()
	if !m.Touched || s.Render() != "" || m.Stdout() != "x" {
		t.Fatalf("Cls: touched %v render %q stdout %q", m.Touched, s.Render(), m.Stdout())
	}
}

func TestMachineInputKeysClock(t *testing.T) {
	m := NewMachine(MachineOptions{Stdin: []string{"hello"}, Keys: "ab", StartMs: 1000})
	line, err := m.ReadLine()
	if err != nil || UTF8(line) != "hello" || m.Stdout() != "hello\n" {
		t.Fatalf("ReadLine = %q, %v; stdout %q", UTF8(line), err, m.Stdout())
	}
	if _, err := m.ReadLine(); err != ErrInputExhausted {
		t.Fatalf("second ReadLine error = %v", err)
	}
	var keys []string
	for i := 0; i < 3; i++ {
		keys = append(keys, UTF8(m.InKey()))
	}
	if strings.Join(keys, ",") != "a,b," {
		t.Fatalf("keys = %q", keys)
	}
	m.Sleep(250)
	m.Sleep(-1)
	if m.ClockMs != 1250 || m.Timer() != 1.25 {
		t.Fatalf("clock %d timer %v", m.ClockMs, m.Timer())
	}
}

func TestMachineOutputLimit(t *testing.T) {
	m := NewMachine(MachineOptions{MaxOutput: 4})
	if err := m.Print(UTF16("abc")); err != nil {
		t.Fatal(err)
	}
	if err := m.Print(UTF16("de")); err != ErrOutputLimit {
		t.Fatalf("error = %v, want ErrOutputLimit", err)
	}
	if m.Stdout() != "abc" {
		t.Fatalf("stdout = %q", m.Stdout())
	}
}

func TestPureImports(t *testing.T) {
	if MathF64(IdxMathPow, 2, 10) != 1024 || MathF64(IdxMathSin, 0, 0) != 0 || MathF64(IdxMathExp, 0, 0) != 1 {
		t.Error("MathF64")
	}
	if UTF8(FormatF64(0.1)) != "0.1" || UTF8(FormatF32(float64(float32(1)/3))) != "0.33333334" || ParseF64(UTF16("12.5")) != 12.5 {
		t.Error("FormatF64/FormatF32/ParseF64")
	}
}
