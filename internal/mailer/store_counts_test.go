package mailer

import (
	"context"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestThreadCountsUnreadAndSnoozedConversations(t *testing.T) {
	ctx := context.Background()
	store, err := OpenStore(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()

	now := time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)
	empty, err := store.ThreadCounts(ctx, now)
	if err != nil || empty.Folders == nil || len(empty.Folders) != 0 || empty.InboxUnread != 0 || empty.Snoozed != 0 {
		t.Fatalf("empty store counts = %+v, %v", empty, err)
	}

	for _, id := range []string{"a", "b", "off", "gone"} {
		if err := store.PutAccount(ctx, Account{ID: id, Protocol: "gmail", Disabled: id == "off"}); err != nil {
			t.Fatal(err)
		}
		if err := store.PutFolders(ctx, id, []Folder{{ID: "in", Name: "Inbox", Kind: "Inbox"}, {ID: "work", Name: "Work", Kind: "custom"}}); err != nil {
			t.Fatal(err)
		}
	}
	later := now.Add(time.Hour)
	message := func(account, folder, remote, thread string, unread bool, snoozed time.Time) Message {
		return Message{AccountID: account, FolderID: folder, RemoteID: remote, ThreadID: thread, Subject: remote,
			Date: now.Add(-time.Hour), Unread: unread, SnoozedUntil: snoozed}
	}
	if _, err := store.PutMessages(ctx, []Message{
		// One conversation with two unread mails counts once.
		message("a", "in", "1", "t1", true, time.Time{}),
		message("a", "in", "2", "t1", true, time.Time{}),
		message("a", "in", "3", "read", false, time.Time{}),
		message("a", "work", "4", "t2", true, time.Time{}),
		// Snoozed beyond now: out of the folder, counted in Snoozed once.
		message("a", "in", "5", "t3", true, later),
		message("a", "in", "6", "t3", false, later),
		// An elapsed snooze is an ordinary unread mail again.
		message("b", "in", "7", "t1", true, now),
		message("off", "in", "8", "t4", true, time.Time{}),
		message("off", "in", "9", "t5", true, later),
		message("gone", "in", "10", "t6", true, time.Time{}),
		message("gone", "in", "11", "t7", true, later),
	}); err != nil {
		t.Fatal(err)
	}
	if err := store.UnlinkAccount(ctx, "gone"); err != nil {
		t.Fatal(err)
	}

	counts, err := store.ThreadCounts(ctx, now)
	if err != nil {
		t.Fatal(err)
	}
	want := ThreadCounts{
		Folders:     map[string]map[string]int{"a": {"in": 1, "work": 1}, "b": {"in": 1}},
		InboxUnread: 2,
		Snoozed:     1,
	}
	if !reflect.DeepEqual(counts, want) {
		t.Fatalf("counts = %+v, want %+v", counts, want)
	}

	// The count query must not touch the stored bodies or raw mail.
	query, args := threadCountsQuery(now, []string{"a", "b"})
	if strings.Contains(query, "body") || strings.Contains(query, "raw") {
		t.Fatalf("count query reads message content: %s", query)
	}
	rows, err := store.db.QueryContext(ctx, "EXPLAIN QUERY PLAN "+query, args...)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	covered := false
	for rows.Next() {
		var id, parent, unused int
		var detail string
		if err := rows.Scan(&id, &parent, &unused, &detail); err != nil {
			t.Fatal(err)
		}
		t.Log(detail)
		covered = covered || strings.Contains(detail, "COVERING INDEX mailer_messages_counts")
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	// Message rows carry large bodies; the counts must stay in the index.
	if !covered {
		t.Fatal("count query is not answered from its covering index")
	}
}

func TestThreadPageReportsTheWholeConversation(t *testing.T) {
	ctx := context.Background()
	store, err := OpenStore(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if err := store.PutAccount(ctx, Account{ID: "a", Protocol: "gmail"}); err != nil {
		t.Fatal(err)
	}
	if err := store.PutFolders(ctx, "a", []Folder{{ID: "in", Name: "Inbox", Kind: "inbox"}, {ID: "sent", Name: "Sent", Kind: "sent"}, {ID: "trash", Name: "Trash", Kind: "trash"}}); err != nil {
		t.Fatal(err)
	}
	put := func(folder, remote, thread string) {
		t.Helper()
		if _, err := store.PutMessages(ctx, []Message{{AccountID: "a", FolderID: folder, RemoteID: remote, ThreadID: thread, Subject: thread}}); err != nil {
			t.Fatal(err)
		}
	}
	// The row counts the mails of the view, the conversation what opening it returns.
	check := func(whole int) {
		t.Helper()
		page, err := store.QueryThreadPage(ctx, MessageQuery{View: "inbox"})
		if err != nil || len(page.Threads) != 2 {
			t.Fatalf("inbox page = %+v, %v", page, err)
		}
		for _, row := range page.Threads {
			opened, err := store.GetThread(ctx, row.ID)
			if err != nil {
				t.Fatal(err)
			}
			count, conversation := 3, whole
			if row.ID == "a:other" {
				count, conversation = 1, 1
			}
			if row.Count != count || row.ConversationCount != conversation || len(opened) != conversation {
				t.Fatalf("%s: count %d, conversation %d, opened %d; want %d and %d", row.ID, row.Count, row.ConversationCount, len(opened), count, conversation)
			}
		}
	}
	for _, remote := range []string{"1", "2", "3"} {
		put("in", remote, "talk")
	}
	put("sent", "4", "talk")
	put("in", "5", "other")
	check(4)
	put("trash", "6", "talk")
	check(5)
}
