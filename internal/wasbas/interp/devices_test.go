package interp

import (
	"encoding/json"
	"testing"
)

// TestDevices runs the pixel, polygon, camera and microphone stand-ins at L1 and
// at L2 with chaos (rows 315-335).
func TestDevices(t *testing.T) {
	src := joinLines(
		"Dim img As Integer = CreateImage(2, 2)",
		"SetPixel img, 1, 0, &H123456",
		"Dim p(,) As Integer",
		"p = ImagePixels(img)",
		"Print \"pix \" & UBound(p, 1) & \" \" & UBound(p, 2) & \" \" & p(0, 0) & \" \" & p(0, 1)",
		"Dim q(,) As Integer",
		"q = ImagePixels(img)",
		"q(1, 1) = -5",
		"q(1, 0) = &H1FF0000",
		"SetImagePixels img, q",
		"Print \"set \" & GetPixel(img, 1, 1) & \" \" & GetPixel(img, 0, 1)",
		"Dim bad(0, 0) As Integer",
		"Try",
		"    SetImagePixels img, bad",
		"    Print \"no error\"",
		"Catch e As RuntimeError",
		"    Print \"bounds \" & e.Number",
		"End Try",
		"Dim cam As Integer = CamImage()",
		"Print \"cam \" & (cam = CamImage()) & \" \" & CamWidth() & \" \" & CamHeight()",
		"Try",
		"    FreeImage cam",
		"    Print \"freed\"",
		"Catch e As RuntimeError",
		"    Print \"free \" & e.Number",
		"End Try",
		"Dim snap As Integer = CamSnapshot()",
		"Print \"snap \" & GetPixel(snap, 3, 3) & \" \" & (snap <> cam)",
		"Print \"mic \" & MicRequest() & \" \" & MicOn() & \" \" & MicRecord(1) & \" \" & MicStop() & \" \" & MicUtterance()",
		"Dim m() As Single",
		"m = MicSamples(3)",
		"Print \"samples \" & (UBound(m) + 1) & \" \" & m(2)",
		"Print \"camreq \" & CamRequest(320, 240) & \" \" & CamOn() & \" \" & CamFrame()",
		"Dim pts(1) As Vec2",
		"pts(0) = Vec2(1, 1)",
		"pts(1) = Vec2(5, 5)",
		"FillPolygon pts, 255",
		"Print \"done\"",
	)
	want := "pix 1 1 -1 1193046\n" +
		"set -1 16711680\n" +
		"bounds 5\n" +
		"cam True 640 480\n" +
		"free 5\n" +
		"snap 0 True\n" +
		"mic False False 0 0 0\n" +
		"samples 3 0\n" +
		"camreq False False 0\n" +
		"done\n"
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopDone || r.Stdout != want {
			t.Fatalf("run %d: stop %s stdout %q error %+v internal %q", i, r.Stop, r.Stdout, r.Error, r.Internal)
		}
		if r.Log.Counts["wb_gfx.polygon"] != 1 {
			t.Errorf("run %d: counts %v", i, r.Log.Counts)
		}
		found := false
		for _, c := range r.Log.Last {
			if c.Name == "wb_gfx.polygon" {
				b, _ := json.Marshal(c)
				found = string(b) == `{"name":"wb_gfx.polygon","args":[2,255,1]}`
				if !found {
					t.Errorf("run %d: polygon logged %s", i, b)
				}
			}
			if c.Name == "wb_mic.request" || c.Name == "wb_cam.image" {
				t.Errorf("run %d: logged %s", i, c.Name)
			}
		}
		if !found {
			t.Errorf("run %d: no polygon entry", i)
		}
	}
}
