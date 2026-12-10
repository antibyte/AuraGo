package interp

import "testing"

// TestQBFlush checks the QB flush (P4c Part 0 section 8.3, F.5) at L1 and at
// L2 with chaos. The last frame reaches the host once after the run, SCREEN 0
// hides the screen in between, and a run that stops with a runtime error
// still shows what it drew. The program prints in SCREEN 0 only, so F3's text
// in graphics modes does not change it.
func TestQBFlush(t *testing.T) {
	src := joinLines("'$DIALECT: QB", "PRINT 6", "SCREEN 13", "PSET (2, 1), 4", "SCREEN 0", "SCREEN 13", "PSET (3, 1), 9")
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopDone || r.Stdout != " 6 \n" || r.Commands["wb_gfx.qb_present"] != 2 || len(r.PixelHash) != 16 {
			t.Errorf("run %d: stop %s stdout %q presents %d hash %q internal %q", i, r.Stop, r.Stdout, r.Commands["wb_gfx.qb_present"], r.PixelHash, r.Internal)
			continue
		}
		f := r.QBFrame
		if f.W != 320 || f.H != 200 || len(f.Pix) != 64000 || len(f.Pal) != 768 {
			t.Errorf("run %d: frame %dx%d with %d pixels and %d palette bytes", i, f.W, f.H, len(f.Pix), len(f.Pal))
			continue
		}
		if f.Pix[323] != 9 || f.Pix[322] != 0 || string(f.Pal[27:30]) != "\x55\x55\xff" {
			t.Errorf("run %d: pixels %d %d, colour 9 = % x", i, f.Pix[322], f.Pix[323], f.Pal[27:30])
		}
	}
	stopped := joinLines("'$DIALECT: QB", "SCREEN 13", "PSET (0, 0), 1", "ERROR 5")
	for i, r := range mediaRuns(t, stopped, Options{}) {
		if r.Stop != StopError || r.Error == nil || r.Error.Number != 5 || r.PixelHash == "" || len(r.QBFrame.Pix) == 0 || r.QBFrame.Pix[0] != 1 {
			t.Errorf("run %d: stop %s error %+v hash %q internal %q", i, r.Stop, r.Error, r.PixelHash, r.Internal)
		}
	}
}
