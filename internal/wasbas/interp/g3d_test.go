package interp

import "testing"

// TestG3dCall runs Phase 6 rows through g3dCall at L1 and at L2 IDE-Run (P6 Part 0 §6.4): an i32 and an f64 result,
// a velocity the model stored, an error 5 caught by Try, and the command log.
func TestG3dCall(t *testing.T) {
	src := joinLines(
		"Dim c As Integer = CreateCube()",
		"PositionEntity c, 1.25, 0, 0",
		"AddBody c, \"dynamic\", \"box\"",
		"SetVelocity c, 0, 2.5, 0",
		"Print c & \" \" & EntityX(c) & \" \" & VelocityY(c)",
		"Try",
		"    RemoveBody 99",
		"Catch e As RuntimeError",
		"    Print \"error \" & e.Number",
		"End Try")
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopDone || r.Stdout != "1 1.25 2.5\nerror 5\n" || r.Log.Counts["wb_phys.add_body"] != 1 {
			t.Errorf("run %d: stop %s stdout %q counts %v error %+v internal %q", i, r.Stop, r.Stdout, r.Log.Counts, r.Error, r.Internal)
		}
	}
}
