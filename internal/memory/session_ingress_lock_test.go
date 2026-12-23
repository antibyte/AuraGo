package memory

import (
	"context"
	"errors"
	"log/slog"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

func newIngressStore(t *testing.T) *SQLiteMemory {
	t.Helper()
	s, err := NewSQLiteMemory(filepath.Join(t.TempDir(), "memory.db"), slog.Default())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Close() })
	return s
}

func TestSessionIngressDoesNotWaitForSessionWrites(t *testing.T) {
	s := newIngressStore(t)
	entered, release := make(chan struct{}), make(chan struct{})
	written := make(chan error, 1)
	go func() {
		written <- s.WithSessionWrite(context.Background(), "busy", func() error {
			close(entered)
			<-release
			return nil
		})
	}()
	<-entered
	defer func() {
		close(release)
		if err := <-written; err != nil {
			t.Error(err)
		}
	}()

	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
	defer cancel()
	_, releaseRun, err := s.RegisterSessionRun(ctx, "busy")
	if err != nil {
		t.Fatalf("RegisterSessionRun waited for a session write: %v", err)
	}
	releaseRun()
	_, releaseTurn, err := s.BeginSessionTurn(ctx, "other")
	if err != nil {
		t.Fatalf("BeginSessionTurn waited for a session write: %v", err)
	}
	releaseTurn()
	if id, err := s.ResolveUserSession(ctx, "default"); err != nil || id != "default" {
		t.Fatalf("ResolveUserSession waited for a session write: %q %v", id, err)
	}
}

func resolveConcurrently(t *testing.T, s *SQLiteMemory) <-chan string {
	t.Helper()
	const resolvers = 8
	ids := make(chan string, resolvers)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	var wg sync.WaitGroup
	wg.Add(resolvers)
	for i := 0; i < resolvers; i++ {
		go func() {
			defer wg.Done()
			id, err := s.ResolveUserSession(ctx, "default")
			if err != nil {
				t.Errorf("ResolveUserSession: %v", err)
			}
			ids <- id
		}()
	}
	go func() { wg.Wait(); cancel(); close(ids) }()
	return ids
}

func agreedSessionID(t *testing.T, ids <-chan string) string {
	t.Helper()
	agreed := ""
	for id := range ids {
		if agreed == "" {
			agreed = id
		}
		if id != agreed {
			t.Fatalf("resolvers disagree: %q and %q", agreed, id)
		}
	}
	return agreed
}

func TestSessionIngressAroundRunningDeletion(t *testing.T) {
	s := newIngressStore(t)

	// The steps of a deletion, held open in the middle.
	s.cancelSessionRuns("default")
	s.sessionWriteMu.Lock()
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
	defer cancel()
	if _, _, err := s.RegisterSessionRun(ctx, "default"); !errors.Is(err, ErrSessionDeleted) {
		t.Errorf("RegisterSessionRun during deletion = %v", err)
	}
	ids := resolveConcurrently(t, s)
	select {
	case id := <-ids:
		s.finishSessionDeletion("default")
		s.sessionWriteMu.Unlock()
		t.Fatalf("resolver did not wait for the running deletion: %q", id)
	case <-time.After(100 * time.Millisecond):
	}
	err := s.purgeChatSessionLocked("default")
	// Cleared before the unlock so that no woken resolver can still see the flag.
	s.finishSessionDeletion("default")
	s.sessionWriteMu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	first := agreedSessionID(t, ids)
	if first == "" || first == "default" {
		t.Fatalf("new generation = %q", first)
	}
	if _, _, err := s.RegisterSessionRun(ctx, "default"); !errors.Is(err, ErrSessionDeleted) {
		t.Fatalf("RegisterSessionRun after deletion = %v", err)
	}

	// A finished deletion is advanced on the normal path while others write.
	if err := s.PurgeChatSession(first); err != nil {
		t.Fatal(err)
	}
	stop, stopped := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(stopped)
		for {
			select {
			case <-stop:
				return
			default:
			}
			if _, err := s.InsertMessage("elsewhere", "user", "concurrent write", false, false); err != nil {
				t.Errorf("InsertMessage: %v", err)
				return
			}
		}
	}()
	second := agreedSessionID(t, resolveConcurrently(t, s))
	close(stop)
	<-stopped
	if second == "" || second == first || second == "default" {
		t.Fatalf("second generation = %q after %q", second, first)
	}
	if session, err := s.GetChatSession(second); err != nil || session == nil {
		t.Fatalf("new default generation hidden from history: %v %v", session, err)
	}
}
