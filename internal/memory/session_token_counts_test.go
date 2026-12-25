package memory

import (
	"context"
	"encoding/binary"
	"log/slog"
	"testing"
)

func TestSessionTokenCountsBoundedAndDetached(t *testing.T) {
	s := &SQLiteMemory{sessionRuns: map[string]map[uint64]context.CancelFunc{}}
	acquire := func(id string) *SessionTokenCounts {
		s.nextSessionRun++
		s.sessionRuns[id] = map[uint64]context.CancelFunc{1: func() {}}
		return s.TokenCountsForRun(id)
	}
	if s.TokenCountsForRun("unregistered") != nil {
		t.Fatal("admitted unregistered session")
	}
	a := acquire("a")
	var k [16]byte
	a.StoreExact(k, 42)
	if got, ok := acquire("a").Lookup(k); !ok || got != 42 {
		t.Fatal("same session missed")
	}
	if _, ok := acquire("b").Lookup(k); ok {
		t.Fatal("shared across sessions")
	}
	for i := 1; i <= len(a.order); i++ {
		var key [16]byte
		binary.LittleEndian.PutUint64(key[:], uint64(i))
		a.StoreExact(key, i)
	}
	if _, ok := a.Lookup(k); ok || len(a.counts) != len(a.order) {
		t.Fatal("count cache unbounded")
	}
	s.cancelSessionRuns("a")
	if s.TokenCountsForRun("a") != nil {
		t.Fatal("acquired page during deletion")
	}
	s.finishSessionDeletion("a")
	a.StoreExact(k, 10)
	if _, ok := acquire("a").Lookup(k); ok {
		t.Fatal("detached page repopulated session")
	}
	for i := range maxTokenCountSessions {
		acquire(string(rune('A' + i + 256)))
	}
	if len(s.sessionCounts) != maxTokenCountSessions || s.sessionCounts["a"] != nil {
		t.Fatal("store did not evict an old session")
	}
}

func TestSessionTokenCountsClear(t *testing.T) {
	s, err := NewSQLiteMemory(":memory:", slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	_, release, err := s.RegisterSessionRun(t.Context(), "chat")
	if err != nil {
		t.Fatal(err)
	}
	defer release()
	for _, clear := range []func(string) error{s.ClearSession, s.Clear} {
		p := s.TokenCountsForRun("chat")
		if err := clear("chat"); err != nil {
			t.Fatal(err)
		}
		if p == nil || p == s.TokenCountsForRun("chat") {
			t.Fatal("cleared session still has its cache")
		}
	}
}
