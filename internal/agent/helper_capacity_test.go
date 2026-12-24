package agent

import (
	"context"
	"errors"
	"testing"
	"time"
)

// All permits are real channels so the checks do not depend on goroutine order.
func TestHelperInteractiveCapacity(t *testing.T) {
	m := &helperLLMManager{sem: make(chan struct{}, helperMaxConcurrent), background: make(chan struct{}, helperMaxConcurrent-1)}
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
	defer cancel()
	take := func(op string) func() {
		t.Helper()
		release, err := m.acquireHelperSlot(ctx, op)
		if err != nil {
			t.Fatal(err)
		}
		return release
	}
	first := take("maintenance_summary_kg")
	second := take("analyze_turn")
	if len(m.background) != cap(m.background) || len(m.sem) != helperMaxConcurrent-1 {
		t.Fatal("background tasks used the interactive slot")
	}
	interactive := take("rag_batch")
	if len(m.sem) != helperMaxConcurrent {
		t.Fatal("interactive calls must respect the total limit")
	}
	blocked, stop := context.WithCancel(ctx)
	stop()
	for _, op := range []string{"rag_batch", "compress_memories"} {
		if _, err := m.acquireHelperSlot(blocked, op); !errors.Is(err, context.Canceled) {
			t.Fatalf("%s: %v", op, err)
		}
	}
	second()
	other := take("rag_batch")
	if _, err := m.acquireHelperSlot(blocked, "content_summaries"); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
	if len(m.background) != 1 {
		t.Fatal("cancelled shared wait leaked a background permit")
	}
	other()
	interactive()
	first()
	if len(m.background) != 0 || len(m.sem) != 0 {
		t.Fatal("helper permits leaked")
	}
	for i := 0; i < helperMaxConcurrent; i++ {
		defer take("rag_batch")()
	}
}
