package compiler

import (
	"context"
	"testing"
	"time"

	"aurago/internal/wasbas/diag"
)

// setSlots changes Slots for one test under the slot lock.
func setSlots(t *testing.T, n int) {
	t.Helper()
	slotMu.Lock()
	old := Slots
	Slots = n
	slotMu.Unlock()
	t.Cleanup(func() {
		slotMu.Lock()
		Slots = old
		slotMu.Unlock()
	})
}

// waitInFlight polls InFlight until it equals want or timeout passes.
func waitInFlight(t *testing.T, want int, timeout time.Duration) {
	t.Helper()
	end := time.Now().Add(timeout)
	for InFlight() != want {
		if time.Now().After(end) {
			t.Fatalf("InFlight = %d after %v, want %d", InFlight(), timeout, want)
		}
		time.Sleep(2 * time.Millisecond)
	}
}

func TestBusySlotGivesWB5008(t *testing.T) {
	waitInFlight(t, 0, time.Second)
	setSlots(t, 1)
	release := make(chan struct{})
	done := make(chan struct{})
	go func() {
		defer close(done)
		guarded(context.Background(), func() int { <-release; return 1 })
	}()
	waitInFlight(t, 1, time.Second)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	start := time.Now()
	res := Check(ctx, hello())
	if elapsed := time.Since(start); elapsed > time.Second {
		t.Errorf("Check waited %v for a slot, want about 20ms", elapsed)
	}
	if len(res.Diagnostics) != 1 || res.Diagnostics[0].Code != "WB5008" || res.Sema != nil || res.FileSet == nil {
		t.Fatalf("want exactly WB5008, got %v", res.Diagnostics)
	}
	if e, _ := diag.Lookup("WB5008"); res.Diagnostics[0].Message != e.Template {
		t.Errorf("message = %q, want %q", res.Diagnostics[0].Message, e.Template)
	}
	close(release)
	<-done
	waitInFlight(t, 0, time.Second)
	if res := Check(context.Background(), hello()); diag.HasErrors(res.Diagnostics) {
		t.Fatalf("a free slot must compile again: %v", res.Diagnostics)
	}
}

func TestSlotHeldUntilWorkReturns(t *testing.T) {
	waitInFlight(t, 0, time.Second)
	release := make(chan struct{})
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	_, ds := guarded(ctx, func() int { <-release; return 1 })
	if len(ds) != 1 || ds[0].Code != "WB5006" {
		t.Fatalf("want WB5006 at the deadline, got %v", ds)
	}
	if n := InFlight(); n != 1 {
		t.Fatalf("InFlight = %d while the work still runs, want 1", n)
	}
	close(release)
	waitInFlight(t, 0, time.Second)
}
