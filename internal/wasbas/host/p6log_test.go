package host

import (
	"math"
	"reflect"
	"testing"
)

// TestLogRounding checks P6 Part 0 P6-11: an f64 argument of a wb_g3d,
// wb_phys or wb_snd.emit_sound call is logged as floor(v*1e6+0.5)/1e6,
// non-finite values keep their text, and every other call keeps all digits.
func TestLogRounding(t *testing.T) {
	third := 1.0 / 3
	var l cmdLog
	l.record("wb_g3d.position_entity", []any{int64(1), third, 1.0000004, -2.0000004, int64(0)})
	l.record("wb_gfx.pset", []any{third, 1.0000004, int64(7)})
	l.record("wb_phys.gravity", []any{math.Inf(1), math.NaN(), 0.25})
	l.record("wb_snd.play_sound", []any{int64(1), third, 0.0, 1.0})
	l.record("wb_snd.emit_sound", []any{int64(1), int64(2), third, 1.0, int64(0)})
	want := [][]any{
		{int64(1), 0.333333, 1.0, -2.0, int64(0)},
		{third, 1.0000004, int64(7)},
		{"Infinity", "NaN", 0.25},
		{int64(1), third, 0.0, 1.0},
		{int64(1), int64(2), 0.333333, 1.0, int64(0)},
	}
	got := l.snapshot().Last
	if len(got) != len(want) {
		t.Fatalf("%d logged calls, want %d", len(got), len(want))
	}
	for i, c := range got {
		if !reflect.DeepEqual(c.Args, want[i]) {
			t.Errorf("%s args %v, want %v", c.Name, c.Args, want[i])
		}
	}
}
