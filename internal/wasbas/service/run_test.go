package service

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"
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
