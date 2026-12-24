package memory

import (
	"io"
	"log/slog"
	"strings"
	"testing"
)

func TestSessionOverviews(t *testing.T) {
	store, err := NewSQLiteMemory(":memory:", slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	insert := func(session, role, content string, internal bool, at string) {
		t.Helper()
		id, err := store.InsertMessage(session, role, content, false, internal)
		if err == nil {
			_, err = store.db.Exec(`UPDATE messages SET timestamp = ? WHERE id = ?`, at, id)
		}
		if err != nil {
			t.Fatal(err)
		}
	}
	insert("app:one:a", "user", "First?", false, "2026-01-01 10:00:00")
	insert("app:one:a", "assistant", "calls a tool", true, "2026-01-01 10:00:01")
	insert("app:one:a", "tool", "tool output", true, "2026-01-01 10:00:02")
	insert("app:one:a", "assistant", "Answer.", false, "2026-01-01 10:00:03")
	insert("app:one:ab", "user", strings.Repeat("ü", 3000), false, "2026-01-02 10:00:00")
	insert("app:one:internal", "user", "[SYSTEM]", true, "2026-01-02 10:00:00")
	insert("app:one", "user", "no conversation", false, "2026-01-02 10:00:00")
	insert("app:one;", "user", "after the range", false, "2026-01-02 10:00:00")
	insert("app:oneself:a", "user", "another prefix", false, "2026-01-02 10:00:00")
	insert("app:one:a", "user", "Second?", false, "2026-01-03 10:00:00")

	list, err := store.SessionOverviews(t.Context(), "app:one:", 10)
	if err != nil || len(list) != 2 || list[0] != (SessionOverview{ID: "app:one:a", FirstQuestion: "First?", CreatedAt: "2026-01-01T10:00:00Z",
		LastActiveAt: "2026-01-03T10:00:00Z", MessageCount: 3}) || list[1].ID != "app:one:ab" || list[1].FirstQuestion != strings.Repeat("ü", overviewQuestionMax) {
		t.Fatalf("%+v, %v", list, err)
	}
	if messages, _ := store.GetSessionMessages("app:one:a"); len(messages) != list[0].MessageCount {
		t.Errorf("%d messages", len(messages))
	}
	if list, _ = store.SessionOverviews(t.Context(), "app:one:", 1); len(list) != 1 || list[0].ID != "app:one:a" {
		t.Errorf("limit: %+v", list)
	}
	if one, err := store.SessionOverview(t.Context(), "app:one:a"); err != nil || one == nil || one.FirstQuestion != "First?" {
		t.Errorf("%+v, %v", one, err)
	}
	for _, id := range []string{"app:one:", "app:one:internal", "app:one:b", ""} {
		if one, err := store.SessionOverview(t.Context(), id); err != nil || one != nil {
			t.Errorf("%q: %+v, %v", id, one, err)
		}
	}
	if _, err := store.SessionOverviews(t.Context(), "", 10); err == nil {
		t.Error("an empty prefix must be refused")
	}

	// A long conversation has its start in the archive.
	if err := store.EnforceSTMPRetentionForSessionContext(t.Context(), "app:one:a", 1, 0); err != nil {
		t.Fatal(err)
	}
	if one, err := store.SessionOverview(t.Context(), "app:one:a"); err != nil || one == nil || one.FirstQuestion != "First?" ||
		one.CreatedAt != "2026-01-01T10:00:00Z" || one.MessageCount != 1 {
		t.Errorf("archived: %+v, %v", one, err)
	}

	if err := store.PurgeChatSession("app:one:a"); err != nil {
		t.Fatal(err)
	}
	// Messages that a stuck deletion left behind stay hidden.
	if _, err := store.db.Exec(`INSERT INTO messages (session_id, role, content) VALUES ('app:one:a', 'user', 'left')`); err != nil {
		t.Logf("the fence refuses the message itself: %v", err)
	}
	if list, err = store.SessionOverviews(t.Context(), "app:one:", 10); err != nil || len(list) != 1 || list[0].ID != "app:one:ab" {
		t.Errorf("after the deletion: %+v, %v", list, err)
	}

	rows, err := store.db.Query(`EXPLAIN QUERY PLAN SELECT session_id FROM messages WHERE session_id BETWEEN 'app:one:' AND 'app:one:z' GROUP BY session_id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var id, parent, unused int
		var detail string
		if err := rows.Scan(&id, &parent, &unused, &detail); err != nil {
			t.Fatal(err)
		}
		if strings.HasPrefix(detail, "SCAN") {
			t.Errorf("the list reads all messages: %s", detail)
		}
	}
}
