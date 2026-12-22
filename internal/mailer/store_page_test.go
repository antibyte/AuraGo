package mailer

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestThreadPagePreviewsOnlyMatchingMailWithoutHTML(t *testing.T) {
	ctx := context.Background()
	store, err := OpenStore(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if err := store.PutAccount(ctx, Account{ID: "a", Protocol: "gmail"}); err != nil {
		t.Fatal(err)
	}
	if err := store.PutFolders(ctx, "a", []Folder{{ID: "in", Name: "Inbox", Kind: "Inbox"}, {ID: "old", Name: "Old", Kind: "archive"}}); err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC().Add(-time.Hour)
	message := func(folder, remote, thread string, age time.Duration) Message {
		return Message{AccountID: "a", FolderID: folder, RemoteID: remote, ThreadID: thread, Subject: remote,
			From: remote + "@example.test", Text: "text " + remote, HTML: "<p>html " + remote + "</p>", Date: now.Add(-age)}
	}
	if _, err := store.PutMessages(ctx, []Message{
		message("in", "first", "t1", 3*time.Minute),
		message("in", "second", "t1", 2*time.Minute),
		message("old", "filed", "t1", time.Minute),
		message("in", "other", "t2", 4*time.Minute),
		message("old", "hidden", "t3", 0),
	}); err != nil {
		t.Fatal(err)
	}

	q := MessageQuery{View: "inbox", AllowedAccountIDs: []string{"a"}, Limit: 1}
	page, err := store.QueryThreadPage(ctx, q)
	if err != nil {
		t.Fatal(err)
	}
	if page.Total != 2 || len(page.Threads) != 1 || page.NextCursor == "" {
		t.Fatalf("first page = %+v", page)
	}
	row := page.Threads[0]
	if row.Subject != "second" || row.Preview != "text second" || len(row.Messages) != 2 || row.ConversationCount != 3 {
		t.Fatalf("row = %+v", row)
	}
	for i, want := range []string{"first", "second"} {
		if m := row.Messages[i]; m.Subject != want || m.HTML != "" || m.Text != "text "+want || m.ThreadID != row.ID {
			t.Fatalf("list message %d = %+v", i, m)
		}
	}
	full, err := store.GetThread(ctx, row.ID)
	if err != nil || len(full) != 3 || full[0].HTML == "" {
		t.Fatalf("opened thread = %+v, %v", full, err)
	}

	q.Cursor = page.NextCursor
	next, err := store.QueryThreadPage(ctx, q)
	if err != nil || next.Total != 2 || len(next.Threads) != 1 || next.Threads[0].Subject != "other" || next.NextCursor != "" {
		t.Fatalf("second page = %+v, %v", next, err)
	}
}

func TestThreadPageTextSearchStaysInTheIndex(t *testing.T) {
	ctx := context.Background()
	store, err := OpenStore(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	q := MessageQuery{Query: "fil", Sender: "x", Subject: "y"}
	where, args := messageWhere(q, false)
	rows, err := store.db.QueryContext(ctx, "EXPLAIN QUERY PLAN SELECT count(*) FROM mailer_messages m INDEXED BY "+threadIndex(q)+" WHERE "+where, args...)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var plan []string
	for rows.Next() {
		var id, parent, unused int
		var detail string
		if err := rows.Scan(&id, &parent, &unused, &detail); err != nil {
			t.Fatal(err)
		}
		plan = append(plan, detail)
	}
	if !strings.Contains(strings.Join(plan, " | "), "COVERING INDEX mailer_messages_filter") {
		t.Fatalf("text search reads message rows: %v", plan)
	}
}
