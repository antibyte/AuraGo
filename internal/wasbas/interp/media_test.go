package interp

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"reflect"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/resume"
)

// TestRGBIntrinsic checks RGB at L0 and L1: an inline i32 expression, no host call.
func TestRGBIntrinsic(t *testing.T) {
	for _, optimize := range []bool{false, true} {
		m := buildProgram(t, "Print RGB(1, 2, 3); RGB(255, 255, 255); RGB(256, -1, 0)\n", optimize)
		r := Run(context.Background(), m, Options{})
		if r.Stop != StopDone || r.Stdout != " 66051 16777215 65280\n" {
			t.Fatalf("opt=%v: stop %s stdout %q error %+v internal %q", optimize, r.Stop, r.Stdout, r.Error, r.Internal)
		}
		for _, h := range m.Hosts {
			if h.Module != "wb" {
				t.Errorf("opt=%v: RGB called the host import %s", optimize, h.FullName())
			}
		}
	}
}

// mediaRuns builds src at L1 and at L2 (IDE-Run) and runs both with o; the L2 run
// adds chaos seed 1 (P3 Part 0 section 4.7).
func mediaRuns(t *testing.T, src string, o Options) []Result {
	t.Helper()
	l2 := buildProgram(t, src, true)
	if err := resume.Lower(l2, resume.Options{Profile: ir.ProfileIDERun}); err != nil {
		t.Fatalf("resume.Lower: %v", err)
	}
	chaos := o
	chaos.Chaos, chaos.Seed = true, 1
	return []Result{Run(context.Background(), buildProgram(t, src, true), o), Run(context.Background(), l2, chaos)}
}

func TestMediaFrameLimit(t *testing.T) {
	for i, r := range mediaRuns(t, joinLines("Flip", "Flip", "Flip", "Print \"never\""), Options{MaxFrames: 2}) {
		if r.Stop != StopFrameLimit || r.Frames != 2 || r.VirtualMs != 33 || r.Stdout != "" || r.Log.Counts["wb_gfx.flip"] != 3 {
			t.Errorf("run %d: stop %s frames %d virtual %d stdout %q counts %v internal %q", i, r.Stop, r.Frames, r.VirtualMs, r.Stdout, r.Log.Counts, r.Internal)
		}
	}
}

func TestMediaKeyScript(t *testing.T) {
	src := joinLines("Dim f As Integer", "For f = 0 To 3", "    Print KeyDown(KEY_RIGHT); KeyHit(KEY_RIGHT); KeyHit(KEY_RIGHT)", "    Flip", "Next")
	o := Options{KeyEvents: []host.KeyEvent{{Frame: 1, Key: "right", Hold: 2}}}
	want := "FalseFalseFalse\nTrueTrueFalse\nTrueFalseFalse\nFalseFalseFalse\n"
	for i, r := range mediaRuns(t, src, o) {
		if r.Stop != StopDone || r.Stdout != want || r.Frames != 4 {
			t.Errorf("run %d: stop %s frames %d stdout %q error %+v internal %q", i, r.Stop, r.Frames, r.Stdout, r.Error, r.Internal)
		}
	}
}

func TestMediaFixedStep(t *testing.T) {
	src := joinLines("Dim f As Integer", "Print FixedStep(1 / 60);", "For f = 1 To 3", "    Flip", "    Print FixedStep(1 / 60); FixedStep(1 / 60);", "Next", "Print")
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopDone || r.Stdout != "FalseTrueFalseTrueFalseTrueFalse\n" {
			t.Errorf("run %d: stop %s stdout %q error %+v internal %q", i, r.Stop, r.Stdout, r.Error, r.Internal)
		}
	}
}

func TestMediaLoadImage(t *testing.T) {
	pic := image.NewNRGBA(image.Rect(0, 0, 3, 2))
	pic.SetNRGBA(0, 0, color.NRGBA{R: 255, A: 255})
	pic.SetNRGBA(1, 0, color.NRGBA{R: 9, G: 9, B: 9, A: 127})
	pic.SetNRGBA(2, 1, color.NRGBA{R: 1, G: 2, B: 3, A: 128})
	var buf bytes.Buffer
	if err := png.Encode(&buf, pic); err != nil {
		t.Fatal(err)
	}
	o := Options{Assets: func(p string) ([]byte, bool) {
		if p == "assets/pic.png" {
			return buf.Bytes(), true
		}
		return nil, false
	}}
	src := joinLines("Dim img As Integer = LoadImage(\"assets/pic.png\")", "Print ImageWidth(img); ImageHeight(img); GetPixel(img, 0, 0); GetPixel(img, 1, 0); GetPixel(img, 2, 1); GetPixel(img, 0, 1)")
	for i, r := range mediaRuns(t, src, o) {
		if r.Stop != StopDone || r.Stdout != " 3 2 16711680-1 66051-1\n" || r.AssetsMissing == nil || len(r.AssetsMissing) != 0 {
			t.Errorf("run %d: stop %s stdout %q missing %v error %+v internal %q", i, r.Stop, r.Stdout, r.AssetsMissing, r.Error, r.Internal)
		}
	}
	missing := joinLines("Print \"a\"", "Dim img As Integer = LoadImage(\"assets/none.png\")", "Print \"b\"")
	for i, r := range mediaRuns(t, missing, o) {
		if r.Stop != StopError || r.Error == nil || r.Error.Number != 53 || r.Error.Line != 2 || r.Stdout != "a\n" || len(r.AssetsMissing) != 1 || r.AssetsMissing[0] != "assets/none.png" {
			t.Errorf("missing run %d: stop %s stdout %q missing %v error %+v", i, r.Stop, r.Stdout, r.AssetsMissing, r.Error)
		}
	}
	for i, r := range mediaRuns(t, joinLines("Dim img As Integer = LoadImage(\"x.png\")"), o) {
		if r.Stop != StopError || r.Error == nil || r.Error.Number != 52 || r.Error.Line != 1 || r.AssetsMissing == nil || len(r.AssetsMissing) != 0 {
			t.Errorf("bad path run %d: stop %s missing %v error %+v", i, r.Stop, r.AssetsMissing, r.Error)
		}
	}
}

func TestMediaPixels(t *testing.T) {
	src := joinLines("Dim img As Integer = CreateImage(4, 3)", "Print GetPixel(img, 1, 1);", "SetPixel img, 1, 1, &H123456",
		"Print GetPixel(img, 1, 1); GetPixel(img, 9, 1); GetPixel(img, 1, -1)", "FreeImage img", "Print GetPixel(img, 0, 0)")
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopError || r.Error == nil || r.Error.Number != 5 || r.Error.Line != 6 || r.Stdout != "-1 1193046-1-1\n" {
			t.Errorf("run %d: stop %s stdout %q error %+v internal %q", i, r.Stop, r.Stdout, r.Error, r.Internal)
		}
	}
}

func TestMediaCommandLog(t *testing.T) {
	src := joinLines("Dim i As Integer", "For i = 1 To 70", "    PSet i, 0.5, 255", "Next", "PSet Exp(1000), -Exp(1000), 1",
		"Circle Exp(1000) - Exp(1000), 2, 3, 4", "DrawText 1.5, 2, \"hello\", 7", "Print KeyDown(KEY_SPACE)", "Flip", "Print \"ok\"")
	wantCounts := map[string]int{"wb_gfx.pset": 71, "wb_gfx.circle": 1, "wb_gfx.draw_text": 1, "wb_in.key_down": 1, "wb_gfx.flip": 1}
	wantLast := map[int]string{
		0:  `{"name":"wb_gfx.pset","args":[11,0.5,255]}`,
		59: `{"name":"wb_gfx.pset","args":[70,0.5,255]}`,
		60: `{"name":"wb_gfx.pset","args":["Infinity","-Infinity",1]}`,
		61: `{"name":"wb_gfx.circle","args":["NaN",2,3,4,-1]}`,
		62: `{"name":"wb_gfx.draw_text","args":[1.5,2,"hello",7]}`,
		63: `{"name":"wb_gfx.flip","args":[]}`,
	}
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopDone || r.Stdout != "False\nok\n" || !reflect.DeepEqual(r.Log.Counts, wantCounts) || len(r.Log.Last) != 64 {
			t.Fatalf("run %d: stop %s stdout %q counts %v last %d internal %q", i, r.Stop, r.Stdout, r.Log.Counts, len(r.Log.Last), r.Internal)
		}
		for k, want := range wantLast {
			b, err := json.Marshal(r.Log.Last[k])
			if err != nil || string(b) != want {
				t.Errorf("run %d: last[%d] = %s (%v), want %s", i, k, b, err, want)
			}
		}
	}
}
