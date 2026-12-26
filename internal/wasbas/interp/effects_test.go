package interp

import (
	"reflect"
	"testing"
)

// Verify deterministic placement, parameter scaling and the two different
// render paths by comparing the actual stamps in the interpreter's log.
func TestEffectStamps(t *testing.T) {
	src := `Effect2D "sparkles", 5, 6, 40, 0.25, &H123456, 0.1, 2, 0, 0.5, 7
Effect2D "SPARKLES", 5, 6, 40, 0.5, &H123456, 0.1, 1, 0, 0.5, 7
Effect2D "sparkles", 5, 6, 40, 0.5, &H123456, 0.1, 1, 0, 0.5, 8
Effect2D "explosion", 10, 10, 80, 1.5
Effect3D "reactor", 1, 2, 3, 0.5, 0, -1, 0
`
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopDone || r.Log.Counts["wb_fx.stamp"] != 18 {
			t.Fatalf("run %d: stop %s, error %+v, counts %v", i, r.Stop, r.Error, r.Log.Counts)
		}
		stamps := r.Log.Last
		if !reflect.DeepEqual(stamps[:5], stamps[5:10]) || reflect.DeepEqual(stamps[5:10], stamps[10:15]) {
			t.Fatal("equal seeds at equal scaled time must match, different seeds must move particles")
		}
		want := []any{int64(0), int64(0), 5.0, 6.0, 0.0, 80.0, 72.0, 0.0, 0.5, int64(0x123456), 0.08}
		if !reflect.DeepEqual(stamps[0].Args, want) {
			t.Errorf("first 2D layer: %v", stamps[0].Args)
		}
		for j, plane := range []int64{4, 4, 2} {
			args := stamps[15+j].Args
			if args[0] != plane || args[2] != 1.0 || args[3] != 2.0 || args[4] != 3.0 {
				t.Errorf("world layer %d: %v", j, args)
			}
		}
	}
}

func TestDistortionStamps(t *testing.T) {
	src := `Effect2D "Swirl", 12, 16, 50, 0.25, &HFF6432, 1.5, 2, -15, 0.6
Effect2D EffectName2D(37), 12, 16, 50, 0.5, -1, 1.5, 1, 345, 0.6
Effect2D "blur", 12, 16, 50, 0, -1, 0
Effect2D "slices", 12, 16, 50, 0, -1, 1, 1, 0, 0
`
	for i, r := range mediaRuns(t, src, Options{}) {
		want := []any{int64(0), int64(34), 12.0, 16.0, 0.0, 50.0, 1.5, 345.0, 0.5, int64(0), 0.6}
		if r.Stop != StopDone || r.Log.Counts["wb_fx.stamp"] != 2 || len(r.Log.Last) != 2 ||
			!reflect.DeepEqual(r.Log.Last[0].Args, want) || !reflect.DeepEqual(r.Log.Last[1].Args, want) {
			t.Errorf("run %d: error %+v, stamps %+v", i, r.Error, r.Log.Last)
		}
	}
}

func TestEffectQueueLimit(t *testing.T) {
	src := `Dim cam As Integer = CreateCamera(60)
Try
    For i As Integer = 1 To 17
        Effect3D "galaxy", 0, 0, 0, 1, 0.5, -1, 4
    Next
Catch e As RuntimeError
    Print "limit " & e.Number
End Try
RenderWorld cam
Effect3D "fire", 0, 0, 0
ClearWorld
Effect3D "spellcast", 0, 0, 0
Print "done"
`
	for i, r := range mediaRuns(t, src, Options{MaxSteps: 30_000_000}) {
		if r.Stop != StopDone || r.Stdout != "limit 7\ndone\n" {
			t.Errorf("run %d: stop %s, output %q, error %+v", i, r.Stop, r.Stdout, r.Error)
		}
	}
}
