package notebooks

import (
	"context"
	"errors"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"aurago/internal/kaggle"
)

func TestNotebookSaveReportsTheRealError(t *testing.T) {
	s, d, p, _, _ := documentFixture(t)
	ctx := context.Background()
	if _, err := s.WriteFile(ctx, p.ID, "broken.ipynb", strings.NewReader("{"), nil); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name, project, file, expected string
		conflict                      bool
	}{
		{"missing file with a revision", p.ID, "gone.ipynb", "abc", true},
		{"create over an unreadable file", p.ID, "broken.ipynb", "*", true},
		{"unreadable file with a revision", p.ID, "broken.ipynb", "abc", false},
		{"wrong suffix", p.ID, "book.txt", "abc", false},
		{"wrong suffix on create", p.ID, "book.txt", "*", false},
		{"invalid name", p.ID, "../book.ipynb", "abc", false},
		{"invalid name on create", p.ID, "../book.ipynb", "*", false},
		{"missing project", strings.Repeat("0", 32), "book.ipynb", "abc", false},
	} {
		_, err := d.Save(ctx, tc.project, tc.file, tc.expected, []byte(preservedNotebook))
		if err == nil || errors.Is(err, ErrConflict) != tc.conflict {
			t.Errorf("%s: %v", tc.name, err)
		}
		if tc.name == "missing project" && (!errors.Is(err, kaggle.ErrProjectNotFound) || !errors.Is(err, os.ErrNotExist)) {
			t.Errorf("%s: %v", tc.name, err)
		}
	}
}

func TestKernelListOrderAndPruning(t *testing.T) {
	s, d, p, _, _ := documentFixture(t)
	k := NewKernels(context.Background(), s, d, &cleanupFailureRuntime{})
	defer k.Close()
	add := func(status string, starting bool) string {
		k.mu.Lock()
		defer k.mu.Unlock()
		k.seq++
		id := "session-" + strconv.FormatUint(k.seq, 10)
		k.sessions[id] = &Session{ID: id, Project: p.ID, File: "book.ipynb", Status: status, seq: k.seq, starting: starting, last: time.Now(), cancel: func() {}}
		return id
	}
	live := add("idle", false)
	starting := add("starting", true)
	var ids []string
	for range keptEndedSessions + 3 {
		ids = append(ids, add("idle", false))
	}
	for _, id := range ids {
		if err := k.Stop(id, "user_stopped"); err != nil {
			t.Fatal(err)
		}
	}
	// A session whose start goroutine still runs is never dropped.
	if err := k.Stop(starting, "user_stopped"); err != nil {
		t.Fatal(err)
	}
	listed := k.List()
	if len(listed) != keptEndedSessions+2 || listed[0].ID != ids[len(ids)-1] {
		t.Fatalf("%d sessions, first %s", len(listed), listed[0].ID)
	}
	if listed[len(listed)-1].ID != live || listed[len(listed)-2].ID != starting {
		t.Fatal("live or starting session pruned or out of order")
	}
	pruned := ids[0]
	if err := k.Stop(pruned, "user_stopped"); err != nil {
		t.Fatalf("stop of a pruned session: %v", err)
	}
	if err := k.Interrupt(pruned); err == nil || err.Error() != "kernel is unavailable" {
		t.Fatalf("interrupt: %v", err)
	}
	if _, err := k.Execute(pruned, "", ""); err == nil || err.Error() != "kernel is not ready or busy" {
		t.Fatalf("execute: %v", err)
	}
	// Restart of a pruned session still reaches Start (here refused for the missing notebook).
	if _, err := k.Restart(pruned); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("restart: %v", err)
	}
	if err := k.Stop("never", "user_stopped"); err == nil {
		t.Fatal("unknown session stopped")
	}
}
