package service

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/host"
)

func TestRunHello(t *testing.T) {
	r := Run(context.Background(), mustProject(t, "Dim n As Integer\nn = 2\nPrint \"Hello\"; n\n"), RunOptions{})
	if r.Status != "done" || r.Stdout != "Hello 2\n" || r.Error != nil || r.Diagnostics == nil || len(r.Diagnostics) != 0 || r.Steps <= 0 {
		t.Fatalf("run = %+v", r)
	}
	b, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`"status":"done"`, `"exit_code":0`, `"error":null`, `"diagnostics":[]`} {
		if !strings.Contains(string(b), want) {
			t.Errorf("run JSON lacks %s: %s", want, b)
		}
	}
}

func TestRunRuntimeError(t *testing.T) {
	p, err := Project([]File{{Path: "src/main.bas", Text: "Print \"before\"\nDim z As Integer\nPrint 10 \x5c z\n"}}, "")
	if err != nil {
		t.Fatal(err)
	}
	r := Run(context.Background(), p, RunOptions{})
	want := RunError{Number: 11, Message: "Division by zero", File: "src/main.bas", Line: 3, Col: 1}
	if r.Status != "error" || r.Stdout != "before\n" || r.Error == nil || *r.Error != want {
		t.Fatalf("run = %+v, error %+v", r, r.Error)
	}
}

func TestRunStdinWarningsAndLimits(t *testing.T) {
	ctx := context.Background()
	r := Run(ctx, mustProject(t, "Dim s As String\nLine Input s\nPrint \"Hi \"; s\n"), RunOptions{Stdin: []string{"Bob"}})
	if r.Status != "done" || r.Stdout != "Bob\nHi Bob\n" {
		t.Errorf("stdin run = %+v", r)
	}
	r = Run(ctx, mustProject(t, "Dim unused As Integer\nPrint 1\n"), RunOptions{})
	if r.Status != "done" || len(r.Diagnostics) != 1 || r.Diagnostics[0].Code != "WB3001" {
		t.Errorf("warning run = %+v", r)
	}
	r = Run(ctx, mustProject(t, "Do\nLoop\n"), RunOptions{MaxSteps: 1000})
	if r.Status != "step_limit" {
		t.Errorf("endless loop with MaxSteps 1000 = %+v", r)
	}
	r = Run(ctx, mustProject(t, "Print m\n"), RunOptions{})
	if r.Status != "compile_error" || r.Error != nil || r.Stdout != "" || len(r.Diagnostics) == 0 || r.Diagnostics[0].Code != "WB2001" {
		t.Errorf("compile error run = %+v", r)
	}
}

func TestRunOptionDefaultsAndCaps(t *testing.T) {
	d := RunOptions{}.interpOptions()
	if d.MaxSteps != 50_000_000 || d.Timeout != 5*time.Second || d.MaxOutput != 1<<20 || d.Chaos {
		t.Errorf("defaults = %+v", d)
	}
	c := RunOptions{MaxSteps: 10_000_000_000, Timeout: time.Hour, MaxOutput: 5, StartMs: 7, Keys: "k", Stdin: []string{"a"}}.interpOptions()
	if c.MaxSteps != 500_000_000 || c.Timeout != 30*time.Second || c.MaxOutput != 5 || c.StartMs != 7 || c.Keys != "k" || len(c.Stdin) != 1 {
		t.Errorf("caps = %+v", c)
	}
}

// TestRunBusyWhenSlotsAreTaken fills both run slots, so a run with a short
// context must give up with "busy" instead of compiling.
func TestRunBusyWhenSlotsAreTaken(t *testing.T) {
	if cap(runSlots) != 2 {
		t.Fatalf("%d run slots, want 2", cap(runSlots))
	}
	for range cap(runSlots) {
		runSlots <- struct{}{}
	}
	defer func() {
		for range cap(runSlots) {
			<-runSlots
		}
	}()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	r := Run(ctx, mustProject(t, "Print 1\n"), RunOptions{})
	if r.Status != "busy" || r.Diagnostics == nil || r.Stdout != "" || r.Error != nil {
		t.Errorf("run = %+v", r)
	}
}

// TestRunMediaOptions runs with frames, a key script and a missing asset, and
// checks key-event validation (P3 Part 0 sections 4.8 and 7.6).
func TestRunMediaOptions(t *testing.T) {
	ctx := context.Background()
	src := "Dim x As Double = 10\nDim f As Integer\nFor f = 1 To 6\n    If KeyDown(KEY_RIGHT) Then x = x + 5\n    Rect x, 0, 4, 4, RGB(0, 255, 0)\n    Flip\nNext\nPrint LoadImage(\"assets/gone.png\")\n"
	keys := []host.KeyEvent{{Frame: 1, Key: "right", Hold: 2}}
	r := Run(ctx, mustProject(t, src), RunOptions{MaxFrames: 10, KeyEvents: keys})
	if r.Status != "error" || r.Error == nil || r.Error.Number != 53 || r.Error.Line != 8 || r.Frames != 6 || len(r.AssetsMissing) != 1 || r.AssetsMissing[0] != "assets/gone.png" {
		t.Fatalf("run = %+v, error %+v", r, r.Error)
	}
	if r.Commands.Counts["wb_gfx.rect"] != 6 || r.Commands.Counts["wb_gfx.load_image"] != 1 || len(r.Commands.Last) != 13 {
		t.Fatalf("commands = %+v", r.Commands)
	}
	for k, want := range []float64{10, 15, 20, 20, 20, 20} {
		if c := r.Commands.Last[2*k]; c.Name != "wb_gfx.rect" || c.Args[0] != want {
			t.Errorf("rect %d = %+v, want x %v", k+1, c, want)
		}
	}
	b, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`"frames":6`, `"commands":{"counts":{`, `"assets_missing":["assets/gone.png"]`} {
		if !strings.Contains(string(b), want) {
			t.Errorf("run JSON lacks %s: %s", want, b)
		}
	}
	r = Run(ctx, mustProject(t, src), RunOptions{MaxFrames: 3, KeyEvents: keys})
	if r.Status != "frame_limit" || r.Frames != 3 || r.AssetsMissing == nil || len(r.AssetsMissing) != 0 {
		t.Errorf("frame limit run = %+v", r)
	}
	for _, bad := range [][]host.KeyEvent{{{Frame: 0, Key: "nokey"}}, {{Frame: -1, Key: "right"}}, {{Frame: 0, Key: "right", Hold: -1}}} {
		if err := ValidateKeyEvents(bad); codeOf(err) != "bad_key" {
			t.Errorf("ValidateKeyEvents(%+v) = %v, want bad_key", bad, err)
		}
	}
	if err := ValidateKeyEvents(keys); err != nil {
		t.Errorf("valid key events: %v", err)
	}
	r = Run(ctx, mustProject(t, src), RunOptions{KeyEvents: []host.KeyEvent{{Key: "nokey"}}})
	if r.Status != "bad_key" || r.Diagnostics == nil || r.Commands.Counts == nil || r.Commands.Last == nil || r.AssetsMissing == nil {
		t.Errorf("bad key run = %+v", r)
	}
}
