package interp

import (
	"encoding/json"
	"testing"
)

// TestQBSoundLog pins the tones that the qbsound prelude queues (P4c H1, Part 0
// P4b-28). PLAY "T120 L4 O4 CDE" gives three MN notes of round(500*7/8) = 438
// ms at round(440*2^(k/12)) = 523, 587 and 659 Hz (N49, N51, N53), each
// followed by a 62 ms rest, and waits 1500 ms. Then, in MB mode: N46 is 440 Hz,
// ML sounds the full 500 ms, P8 is a 250 ms rest, SOUND 500, 200 lasts
// round(200*5000/91) = 10989 ms in two tones, a frequency above 20000 Hz is
// silence, and none of them waits.
func TestQBSoundLog(t *testing.T) {
	src := joinLines("'$DIALECT: QB", `PLAY "T120 L4 O4 CDE"`, `PLAY "MB ML O3 N46 P8"`, "SOUND 500, 200", "SOUND 25000, 1")
	want := []string{"[523,438,0]", "[0,62,0]", "[587,438,0]", "[0,62,0]", "[659,438,0]", "[0,62,0]",
		"[440,500,0]", "[0,250,0]", "[500,10000,0]", "[500,989,0]", "[0,55,0]"}
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopDone || r.VirtualMs != 1500 || len(r.Log.Last) != len(want) {
			t.Fatalf("run %d: stop %s virtual %d logged %d error %+v internal %q", i, r.Stop, r.VirtualMs, len(r.Log.Last), r.Error, r.Internal)
		}
		for k, args := range want {
			w := `{"name":"wb_snd.tone","args":` + args + `}`
			if b, err := json.Marshal(r.Log.Last[k]); err != nil || string(b) != w {
				t.Errorf("run %d: tone %d = %s (%v), want %s", i, k, b, err, w)
			}
		}
	}
}
