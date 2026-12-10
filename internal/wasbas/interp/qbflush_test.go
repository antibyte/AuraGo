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

// TestQBPalette checks what POINT cannot read back (P4c F.2, CR-F19): the
// default palettes of modes 1 and 13, the 6-bit PALETTE conversion, PALETTE
// without arguments, and black entries beyond the mode's colour count.
func TestQBPalette(t *testing.T) {
	progs := []struct {
		src  string
		want map[int]string // palette entry: R, G, B
	}{
		{joinLines("'$DIALECT: QB", "SCREEN 1", "PALETTE 2, &H3F0010", "PSET (0, 0), 2"),
			map[int]string{1: "\x55\xff\xff", 2: "\x41\x00\xff", 3: "\xff\xff\xff", 4: "\x00\x00\x00"}},
		{joinLines("'$DIALECT: QB", "SCREEN 13", "PALETTE 3, 0", "PALETTE", "PSET (0, 0), 40"),
			map[int]string{3: "\x00\xaa\xaa", 15: "\xff\xff\xff", 20: "\x44\x44\x44", 33: "\x3f\x00\xff", 40: "\xff\x00\x00", 128: "\x38\x38\x71", 248: "\x00\x00\x00"}},
	}
	for _, p := range progs {
		for i, r := range mediaRuns(t, p.src, Options{}) {
			if r.Stop != StopDone || len(r.QBFrame.Pal) != 768 {
				t.Errorf("run %d: stop %s, %d palette bytes, internal %q", i, r.Stop, len(r.QBFrame.Pal), r.Internal)
				continue
			}
			for e, rgb := range p.want {
				if got := string(r.QBFrame.Pal[3*e : 3*e+3]); got != rgb {
					t.Errorf("run %d: palette entry %d = % x, want % x", i, e, got, rgb)
				}
			}
		}
	}
}

// TestQBWait checks the frame sync WAIT &H3DA, 8 (CR-F18): it presents the
// frame and counts toward the frame limit like Flip, and WAIT &H3DA, 8, 8
// returns at once, so the classic pair costs one frame.
func TestQBWait(t *testing.T) {
	src := joinLines("'$DIALECT: QB", "SCREEN 13", "FOR i = 1 TO 9", "PSET (i, 0), 4", "WAIT &H3DA, 8, 8", "WAIT &H3DA, 8", "NEXT")
	for i, r := range mediaRuns(t, src, Options{MaxFrames: 3}) {
		if r.Stop != StopFrameLimit || r.Commands["wb_gfx.flip"] != 4 || r.Commands["wb_gfx.qb_present"] != 4 {
			t.Errorf("run %d: stop %s flips %d presents %d internal %q", i, r.Stop, r.Commands["wb_gfx.flip"], r.Commands["wb_gfx.qb_present"], r.Internal)
			continue
		}
		if p := r.QBFrame.Pix; len(p) != 64000 || p[4] != 4 || p[5] != 0 {
			t.Errorf("run %d: the last frame does not end at x = 4", i)
		}
	}
}
