package main

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"io"
	"os"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

func init() {
	register("qbshot", "[--scale N] [--frames N] [--steps N] PATH OUT.png", cmdQBShot)
}

// cmdQBShot compiles PATH, runs it at L0 without stdin or keys and writes the
// QB screen shown at the end of the run as an RGB PNG for review (P4c F.8,
// CR-F21). Each QB pixel becomes an N x N block (--scale, default 2, no
// aspect correction). --frames is the frame limit of the run (default 0:
// none), so a WAIT loop that never ends shows its frame N. --steps is the
// step limit of the run (default 0: the interpreter's 50M); a demo shown
// at a late frame needs a higher one. It prints the
// size, the pixel hash and the stop, and exits 1 when the run ends without a
// QB screen.
func cmdQBShot(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("qbshot", stderr)
	scale := fl.Int("scale", 2, "output pixels per QB pixel, 1-8")
	frames := fl.Int("frames", 0, "frame limit of the run (0: none)")
	steps := fl.Int64("steps", 0, "step limit of the run (0: the interpreter default)")
	pos, err := parseFlags(fl, args)
	if err != nil {
		return exitUsage
	}
	if len(pos) != 2 || *scale < 1 || *scale > 8 || *frames < 0 || *steps < 0 {
		fmt.Fprintln(stderr, "qbshot: want PATH and OUT.png, --scale in 1..8, --frames >= 0 and --steps >= 0")
		return exitUsage
	}
	p, ok := loadProject(pos[0], stderr)
	if !ok {
		return exitUsage
	}
	ctx := context.Background()
	res := compiler.IR(ctx, p, ir.L0, ir.ProfileNone)
	printDiags(stderr, res.FileSet, res.Diagnostics)
	if res.Module == nil {
		return moduleExit(res.Diagnostics)
	}
	r := interp.Run(ctx, res.Module, interp.Options{MaxFrames: *frames, MaxSteps: *steps})
	f := r.QBFrame
	if f.W == 0 {
		fmt.Fprintf(stderr, "qbshot: the run ended with stop %s and no QB screen\n", r.Stop)
		return exitCompile // exit 1 (F.8)
	}
	s := *scale
	img := image.NewRGBA(image.Rect(0, 0, f.W*s, f.H*s))
	for y := 0; y < f.H*s; y++ {
		for x := 0; x < f.W*s; x++ {
			i := 3 * int(f.Pix[(y/s)*f.W+x/s])
			img.SetRGBA(x, y, color.RGBA{R: f.Pal[i], G: f.Pal[i+1], B: f.Pal[i+2], A: 255})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		fmt.Fprintf(stderr, "qbshot: %v\n", err)
		return exitInternal
	}
	if err := os.WriteFile(pos[1], buf.Bytes(), 0o644); err != nil {
		fmt.Fprintf(stderr, "qbshot: %v\n", err)
		return exitUsage
	}
	fmt.Fprintf(stdout, "%s %dx%d hash %s stop %s\n", pos[1], f.W, f.H, r.PixelHash, r.Stop)
	return exitOK
}
