// Package host declares the WasBas host imports (Part 0 §4.7) and implements them in Go.
package host

import "aurago/internal/wasbas/ir"

// ValType is a logical host value type.
type ValType uint8

const (
	VI32 ValType = iota + 1
	VI64
	VF32
	VF64
	VStr
)

// Import describes one host import.
type Import struct {
	Module   string
	Name     string
	Params   []ValType
	Results  []ValType
	Suspends bool
	Fetch    string
	ErrCode  bool
	NoReturn bool
	JSFile   string
	Phase    int
	Doc      string
}

// Registry is exactly the Part 0 §4.7 table, in order (index = row number - 1).
var Registry = []Import{
	{Module: "wb", Name: "print_str", Params: []ValType{VStr}, JSFile: "console.js", Phase: 1, Doc: "Screen `print(text)` (§6.5) and append to the stdout stream"},
	{Module: "wb", Name: "print_zone", JSFile: "console.js", Phase: 1, Doc: "Zone advance (§6.5); its spaces or `\"\x5cn\"` also go to the stream"},
	{Module: "wb", Name: "cls", JSFile: "console.js", Phase: 1, Doc: "Clear, cursor 1,1"},
	{Module: "wb", Name: "locate", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "console.js", Phase: 1, Doc: "−1 = keep; valid ranges 1..H / 1..W, else return 5 with no change; else 0"},
	{Module: "wb", Name: "color", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "console.js", Phase: 1, Doc: "−1 = keep; 0..15 each, else 5"},
	{Module: "wb", Name: "width", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "console.js", Phase: 1, Doc: "cols ∈ {40,80}; rows −1 = keep or ∈ {25,43,50}; else 5; resize and clear"},
	{Module: "wb", Name: "input_line", Results: []ValType{VStr}, Suspends: true, Fetch: "res_str", JSFile: "console.js", Phase: 1, Doc: "Request one line. On delivery: echo `line+\"\x5cn\"` via print. No line left: stop `input_exhausted`"},
	{Module: "wb", Name: "inkey", Results: []ValType{VStr}, JSFile: "console.js", Phase: 1, Doc: "Next code unit of the key queue, or \"\""},
	{Module: "wb", Name: "sleep", Params: []ValType{VI32}, Suspends: true, JSFile: "core.js", Phase: 1, Doc: "Virtual clock += max(ms, 0); ms < 0 = \"until key\" (headless: no delay, key not consumed)"},
	{Module: "wb", Name: "timer", Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "Clock ms / 1000"},
	{Module: "wb", Name: "slice", Suspends: true, JSFile: "core.js", Phase: 1, Doc: "Fuel exhausted. Before continuing (status 0) the host refills fuel (`wb_set_fuel`)"},
	{Module: "wb", Name: "rt_error", Params: []ValType{VI32, VI32}, NoReturn: true, JSFile: "core.js", Phase: 1, Doc: "Runtime error; NoReturn"},
	{Module: "wb", Name: "end", Params: []ValType{VI32}, NoReturn: true, JSFile: "core.js", Phase: 1, Doc: "Program end with exit code; NoReturn"},
	{Module: "wb", Name: "math_sin", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "`Math.sin` / `math.Sin`"},
	{Module: "wb", Name: "math_cos", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "cos"},
	{Module: "wb", Name: "math_tan", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "tan"},
	{Module: "wb", Name: "math_atan", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "atan"},
	{Module: "wb", Name: "math_exp", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "exp"},
	{Module: "wb", Name: "math_log", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "natural log (caller guarantees > 0)"},
	{Module: "wb", Name: "math_pow", Params: []ValType{VF64, VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "`Math.pow` / `math.Pow`"},
	{Module: "wb", Name: "fmt_f64", Params: []ValType{VF64}, Results: []ValType{VStr}, JSFile: "core.js", Phase: 1, Doc: "`Str` text of a Double (§6.6)"},
	{Module: "wb", Name: "fmt_f32", Params: []ValType{VF32}, Results: []ValType{VStr}, JSFile: "core.js", Phase: 1, Doc: "`Str` text of a Single (§6.6)"},
	{Module: "wb", Name: "parse_f64", Params: []ValType{VStr}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "`Val` (§6.6)"},
	{Module: "wb", Name: "res_i32", Results: []ValType{VI32}, JSFile: "core.js", Phase: 1, Doc: "Pending i32 result (unused in P1)"},
	{Module: "wb", Name: "res_f64", Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "Pending f64 result (unused in P1)"},
	{Module: "wb", Name: "res_str", Results: []ValType{VStr}, JSFile: "core.js", Phase: 1, Doc: "Pending string result"},
}

// Registry indexes of the imports the Go machine dispatches on.
const (
	IdxPrintStr  = 0
	IdxPrintZone = 1
	IdxCls       = 2
	IdxLocate    = 3
	IdxColor     = 4
	IdxWidth     = 5
	IdxInputLine = 6
	IdxInkey     = 7
	IdxSleep     = 8
	IdxTimer     = 9
	IdxSlice     = 10
	IdxRtError   = 11
	IdxEnd       = 12
	IdxMathSin   = 13
	IdxMathCos   = 14
	IdxMathTan   = 15
	IdxMathAtan  = 16
	IdxMathExp   = 17
	IdxMathLog   = 18
	IdxMathPow   = 19
	IdxFmtF64    = 20
	IdxFmtF32    = 21
	IdxParseF64  = 22
	IdxResI32    = 23
	IdxResF64    = 24
	IdxResStr    = 25
)

var index = func() map[string]int {
	ix := make(map[string]int, len(Registry))
	for i, imp := range Registry {
		ix[imp.Module+"."+imp.Name] = i
	}
	return ix
}()

// Lookup finds an import by its full name ("wb.print_str").
func Lookup(fullName string) (Import, bool) {
	i, ok := index[fullName]
	if !ok {
		return Import{}, false
	}
	return Registry[i], true
}

// IRType maps a logical host type to its IR type in m (VStr = ref $str).
func IRType(m *ir.Module, vt ValType) ir.Type {
	switch vt {
	case VI32:
		return ir.I32
	case VI64:
		return ir.I64
	case VF32:
		return ir.F32
	case VF64:
		return ir.F64
	case VStr:
		return ir.Ref(m.StrType())
	}
	panic("host: unknown value type")
}

func irTypes(m *ir.Module, vts []ValType) []ir.Type {
	if len(vts) == 0 {
		return nil
	}
	out := make([]ir.Type, len(vts))
	for i, vt := range vts {
		out[i] = IRType(m, vt)
	}
	return out
}

// Use returns m's HostImport for fullName, appending it to m.Hosts on first use.
// It panics on an unknown name.
func Use(m *ir.Module, fullName string) *ir.HostImport {
	for _, h := range m.Hosts {
		if h.FullName() == fullName {
			return h
		}
	}
	i, ok := index[fullName]
	if !ok {
		panic("host: unknown import " + fullName)
	}
	imp := Registry[i]
	h := &ir.HostImport{Index: len(m.Hosts), Registry: i, Module: imp.Module, Name: imp.Name, Params: irTypes(m, imp.Params), Results: irTypes(m, imp.Results), Suspends: imp.Suspends, Fetch: imp.Fetch, ErrCode: imp.ErrCode, NoReturn: imp.NoReturn}
	m.Hosts = append(m.Hosts, h)
	return h
}
