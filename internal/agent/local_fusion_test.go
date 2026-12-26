package agent

import (
	"context"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/memory"
)

type localTurnVectors struct {
	*memory.ChromemVectorDB
	hints chan string
}

func (v localTurnVectors) WarmLocalQueryVector(ctx context.Context, q string) {
	v.WarmQueryVectors(ctx, []string{q})
	v.hints <- q
}

func TestTurnRetrievalLocalFusionOverlapsHelper(t *testing.T) {
	f := newTurnFixture(t)
	hints := make(chan string, 2)
	f.run.LongTermMem = localTurnVectors{f.vdb, hints}
	var hint string
	f.helper.hold = func() {
		select {
		case hint = <-hints:
		case <-time.After(5 * time.Second):
		}
	}
	if err := f.ask(t.Context(), "how does the nas backup schedule work"); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(hint, "Backup schedule") || len(hints) != 0 {
		t.Fatalf("expected exactly one leading candidate, got %q", hint)
	}
	if got := f.sections(); got != turnGoldenSections {
		t.Fatalf("changed memory context: %q", got)
	}
	inputs, _ := f.server.requests()
	// This adapter is not a concrete Chromem store, so the helper's
	// expanded search also runs. Each distinct input must occur once.
	want := []string{"how does the nas backup schedule work", "Storage nas backup box", "nas backup snapshot retention", hint}
	slices.Sort(inputs)
	slices.Sort(want)
	if !slices.Equal(inputs, want) {
		t.Fatalf("vector requests: got %q, want %q", inputs, want)
	}
}

func TestTurnRetrievalRemoteFusionWaitsForSelection(t *testing.T) {
	f := newTurnFixture(t)
	if err := f.ask(t.Context(), "how does the nas backup schedule work"); err != nil {
		t.Fatal(err)
	}
	inputs, times := f.server.requests()
	for i, q := range inputs {
		if strings.Contains(q, "Backup schedule") {
			if f.helper.answeredAt.IsZero() || times[i].Before(f.helper.answeredAt) {
				t.Fatal("remote vector requested before selection")
			}
			return
		}
	}
	t.Fatal("missing selected lookup")
}
