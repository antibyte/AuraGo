package lower

import (
	"strconv"
	"strings"
	"testing"

	"aurago/internal/wasbas/ir"
)

func switches(m *ir.Module) int {
	n := 0
	for _, f := range m.Funcs {
		for _, b := range f.Blocks {
			if b.Term.Kind == ir.TermSwitch {
				n++
			}
		}
	}
	return n
}

func selectSrc(dim, subject string, cases ...string) string {
	return lines(dim, "Input x", "Select Case "+subject, strings.Join(cases, "\n"), "  Case Else", "    Print 0", "End Select")
}

func TestSelectCaseSwitch(t *testing.T) {
	c := func(items ...string) []string {
		var out []string
		for i, it := range items {
			out = append(out, "  Case "+it, "    Print "+strconv.Itoa(i))
		}
		return out
	}
	var opcodeCases, sparseByteCases []string
	for i := 0; i < 64; i++ {
		opcodeCases = append(opcodeCases, strconv.Itoa(i*4))
	}
	opcodeCases = append(opcodeCases, "254")
	for i := 0; i < 7; i++ {
		sparseByteCases = append(sparseByteCases, strconv.Itoa(i*30))
	}
	sparseByteCases = append(sparseByteCases, "255")
	yes := map[string]string{
		"dense":       selectSrc("Dim x As Integer", "x", c("1", "2", "3", "4")...),
		"ranges":      selectSrc("Dim x As Integer", "x", c("1 To 3", "5 To 6")...),
		"duplicate":   selectSrc("Dim x As Integer", "x", c("1, 2", "2, 3", "4")...),
		"prefix":      selectSrc("Dim x As Integer", "x", c("1", "2", "3", "4", "Is > 9", "5")...),
		"byte":        selectSrc("Dim x As Byte", "x", c("1", "2", "3", "4")...),
		"opcodeTable": selectSrc("Dim x As Integer", "x", c(opcodeCases...)...),
	}
	no := map[string]string{
		"three":      selectSrc("Dim x As Integer", "x", c("1", "2", "3")...),
		"sparse":     selectSrc("Dim x As Integer", "x", c("1", "3", "5", "50")...),
		"sparseByte": selectSrc("Dim x As Integer", "x", c(sparseByteCases...)...),
		"wide":       selectSrc("Dim x As Integer", "x", c("1", "2", "3", "4000")...),
		"long":      selectSrc("Dim x As Long", "x", c("1", "2", "3", "4")...),
		"double":    selectSrc("Dim x As Double", "x", c("1", "2", "3", "4")...),
		"string":    selectSrc("Dim x As String", "x", c(`"a"`, `"b"`, `"c"`, `"d"`)...),
		"firstIs":   selectSrc("Dim x As Integer", "x", c("Is < 0", "1", "2", "3", "4")...),
		"variable":  selectSrc("Dim x As Integer\nDim y As Integer = 2", "x", c("y", "1", "2", "3", "4")...),
		"hugeRange": selectSrc("Dim x As Integer", "x", c("1 To 5000")...),
		"shadowed":  selectSrc("Dim x As Integer", "x", c("1", "2", "3", "4", "1, 2")...),
	}
	for name, src := range yes {
		if got := switches(compile(t, src)); got != 1 {
			t.Errorf("%s: %d switches, want 1", name, got)
		}
	}
	for name, src := range no {
		if got := switches(compile(t, src)); got != 0 {
			t.Errorf("%s: %d switches, want 0", name, got)
		}
	}
}
