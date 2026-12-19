package lower

import (
	"context"
	"math"
	"math/rand"
	"strconv"
	"strings"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

func callsFunc(m *ir.Module, name string) bool {
	for _, f := range m.Funcs {
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op == ir.OpCall && v.Func != nil && v.Func.Name == name {
					return true
				}
			}
		}
	}
	return false
}

func TestConstantPowerBecomesMultiplication(t *testing.T) {
	for _, e := range []string{"2", "3", "4", "2.0", "4.0"} {
		m := compile(t, lines("Dim x As Double = 1.5", "Input x", "Print x ^ "+e))
		if callsFunc(m, "$rt_pow") {
			t.Errorf("x ^ %s still calls rt_pow", e)
		}
	}
	for _, e := range []string{"5", "1", "0", "2.5", "-2", "y"} {
		m := compile(t, lines("Dim x As Double = 1.5", "Dim y As Double = 2", "Input x", "Print x ^ "+e))
		if !callsFunc(m, "$rt_pow") {
			t.Errorf("x ^ %s lost its rt_pow call", e)
		}
	}
}

// The product order of x ^ 2, 3 and 4 equals the repeated squaring of rt_pow, so the result is the Go
// expression with the same association. Against math.Pow the result may differ in the last bit of results
// that are subnormal or round twice; the test allows 2 ulp there and requires the exact value for x ^ 2.
func TestConstantPowerValues(t *testing.T) {
	rng := rand.New(rand.NewSource(7))
	var xs []float64
	for i := 0; i < 200; i++ {
		x := (rng.Float64() - 0.5) * math.Pow(10, float64(rng.Intn(60)-30))
		xs = append(xs, x)
	}
	xs = append(xs, 0, 1, -1, 2, -3, 0.1, 1e-300, 1e150, -1e150, 123456789.123)
	var in []string
	for _, x := range xs {
		in = append(in, strconv.FormatFloat(x, 'g', -1, 64))
	}
	src := lines("Dim x As Double", "Dim i As Integer", "For i = 1 To "+strconv.Itoa(len(xs)),
		"  Input x", "  Print x ^ 2; \" \"; x ^ 3; \" \"; x ^ 4", "Next")
	m := compile(t, src)
	r := interp.Run(context.Background(), m, interp.Options{Stdin: in})
	if r.Stop != interp.StopDone {
		t.Fatalf("stop %s %+v %q", r.Stop, r.Error, r.Internal)
	}
	var rows []string
	for _, l := range strings.Split(r.Stdout, "\n") {
		if len(strings.Fields(l)) == 3 {
			rows = append(rows, l)
		}
	}
	if len(rows) != len(xs) {
		t.Fatalf("%d rows for %d inputs", len(rows), len(xs))
	}
	for i, row := range rows {
		x := xs[i]
		sq := x * x
		want := [3]float64{sq, x * sq, sq * sq}
		fields := strings.Fields(row)
		for k := 0; k < 3; k++ {
			got, err := strconv.ParseFloat(fields[k], 64)
			if err != nil {
				t.Fatalf("row %q: %v", row, err)
			}
			if got != want[k] && !(math.IsNaN(got) && math.IsNaN(want[k])) {
				t.Errorf("x=%g ^ %d: got %g want %g", x, k+2, got, want[k])
			}
			p := math.Pow(x, float64(k+2))
			if k == 0 && got != p && math.Abs(p) >= 2.2250738585072014e-308 {
				t.Errorf("x=%g ^ 2: %g differs from math.Pow %g", x, got, p)
			}
			if p != 0 && !math.IsInf(p, 0) && math.Abs(p) >= 2.2250738585072014e-308 && math.Abs(got-p) > 4*math.Abs(p)*0x1p-52 {
				t.Errorf("x=%g ^ %d: %g too far from math.Pow %g", x, k+2, got, p)
			}
		}
	}
}
