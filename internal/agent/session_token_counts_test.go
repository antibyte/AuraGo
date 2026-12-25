package agent

import (
	"context"
	"log/slog"
	"testing"

	"aurago/internal/memory"
	"aurago/internal/prompts"
)

func TestTokenCountCacheAcrossRuns(t *testing.T) {
	s, err := memory.NewSQLiteMemory(":memory:", slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	_, end, err := s.RegisterSessionRun(t.Context(), "history")
	if err != nil {
		t.Fatal(err)
	}
	defer end()
	calls := 0
	count := func(context.Context, string) (int, bool) { calls++; return calls * 100, calls != 1 }
	for _, tc := range []struct {
		text, model string
		base        int
	}{
		{"same", "gpt-4o", 100}, // estimate
		{"same", "claude", 200}, // encoder recovered
		{"same", "gemini", 200},
		{"edit", "claude", 300},
		{"same", "gpt-4o", 200},
	} {
		c := newTokenCountCache(2)
		c.session = s.TokenCountsForRun("history")
		if got, want := c.count(tc.text, tc.model, count), prompts.ModelTokenCount(tc.base, tc.model); got != want {
			t.Fatalf("%s %s: got %d want %d", tc.model, tc.text, got, want)
		}
	}
	if calls != 3 {
		t.Fatalf("%d encoder calls", calls)
	}
}
