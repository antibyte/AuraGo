package host

import (
	"strconv"
	"strings"
)

// TextImports adds the numeric formatting ABI after existing imports.
func textImports() []Import {
	return []Import{
		{Module: "wb", Name: "format_i64", Params: []ValType{VI64, VStr}, Results: []ValType{VStr}, JSFile: "core.js", Phase: 8, Doc: "Format a signed integer using D, X or F with optional precision."},
		{Module: "wb", Name: "format_f64", Params: []ValType{VF64, VStr}, Results: []ValType{VStr}, JSFile: "core.js", Phase: 8, Doc: "Format a number using F, E or G with optional precision."},
		{Module: "wb", Name: "scalar_op", Params: []ValType{VStr, VStr, VStr, VStr}, Results: []ValType{VStr}, JSFile: "core.js", Phase: 8, Doc: "Validate or compute an exact scalar from canonical values."},
	}
}

// FormatNumber formats invariant numeric values. Unknown formats return an empty string.
func FormatNumber(i int64, f float64, integer bool, spec string) string {
	if spec == "" {
		if integer {
			return strconv.FormatInt(i, 10)
		}
		return UTF8(FormatF64(f))
	}
	code := strings.ToUpper(spec[:1])
	precision := 2
	if len(spec) > 1 {
		n, err := strconv.Atoi(spec[1:])
		if err != nil || n < 0 || n > 20 {
			return ""
		}
		precision = n
	}
	switch code {
	case "D", "X":
		if !integer {
			return ""
		}
		base := 10
		if code == "X" {
			base = 16
		}
		s := strconv.FormatInt(i, base)
		sign := ""
		if strings.HasPrefix(s, "-") {
			sign = "-"
			s = s[1:]
		}
		if len(spec) == 1 {
			precision = 0
		}
		if len(s) < precision {
			s = strings.Repeat("0", precision-len(s)) + s
		}
		if code == "X" && spec[0] == 'X' {
			s = strings.ToUpper(s)
		}
		return sign + s
	case "F", "E", "G":
		if integer && code == "F" {
			s := strconv.FormatInt(i, 10)
			if precision == 0 {
				return s
			}
			return s + "." + strings.Repeat("0", precision)
		}
		if integer {
			f = float64(i)
		}
		verb := strings.ToLower(code)[0]
		if spec[0] >= 'A' && spec[0] <= 'Z' {
			verb = code[0]
		}
		if code == "F" {
			verb = 'f'
		}
		return strconv.FormatFloat(f, verb, precision, 64)
	}

	return ""
}
