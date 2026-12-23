package mailer

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"
)

func TestLocalThreadFiltersMatchOneMessage(t *testing.T) {
	ctx := context.Background()
	store, err := OpenStore(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	for _, id := range []string{"a", "b"} {
		if err := store.PutAccount(ctx, Account{ID: id, Protocol: "imap"}); err != nil {
			t.Fatal(err)
		}
	}
	start := time.Date(2026, 10, 25, 0, 0, 0, 0, time.UTC)
	first := Message{
		AccountID: "a", FolderID: "mail", RemoteID: "1", Date: start, MessageID: "<first@example.test>",
		Subject: "Report 50%_1", From: "Ana <ana@example.test>", CC: []string{"Dev <dev@example.test>"},
		Unread: true, Starred: true, AttachmentCount: 2, Snippet: "Matching preview",
	}
	reply := Message{AccountID: "a", FolderID: "mail", RemoteID: "2", Date: start.Add(time.Hour), InReplyTo: first.MessageID,
		Subject: "Other", From: "Bob", To: []string{"support@example.test"}}
	other := first
	other.AccountID = "b"
	excluded := first
	excluded.RemoteID, excluded.MessageID, excluded.Date = "3", "<end@example.test>", start.Add(24*time.Hour)
	hydrated := first
	hydrated.RemoteID, hydrated.MessageID, hydrated.Subject = "4", "<file@example.test>", "Report 50XY1"
	hydrated.AttachmentCount, hydrated.Attachments = 0, []Attachment{{ID: "pdf", Filename: "file.pdf"}}
	hydrated.To, hydrated.CC = []string{"dev@example.test"}, nil
	if _, err := store.PutMessages(ctx, []Message{first, reply, other, excluded, hydrated}); err != nil {
		t.Fatal(err)
	}

	q := MessageQuery{AllowedAccountIDs: []string{"a"}, Query: "ana", Sender: "ANA@", Recipient: "dev@", Subject: "50%_",
		Unread: true, Starred: true, HasAttachments: true, Since: start, Before: excluded.Date}
	page, err := store.QueryThreadPage(ctx, q)
	if err != nil || page.Total != 1 || len(page.Threads) != 1 {
		t.Fatalf("filtered page = %+v, %v", page, err)
	}
	row := page.Threads[0]
	if row.Count != 1 || row.Subject != first.Subject || row.Preview != first.Snippet || len(row.Messages) != 1 || !row.Starred {
		t.Fatalf("wrong matching preview: %+v", row)
	}
	if full, err := store.GetThread(ctx, row.ID); err != nil || len(full) != 2 {
		t.Fatalf("reader lost the rest of the conversation: %+v, %v", full, err)
	}
	q.Subject = ""
	if page, err := store.QueryThreadPage(ctx, q); err != nil || page.Total != 2 {
		t.Fatalf("metadata and hydrated attachments must both match: %+v, %v", page, err)
	}
	q.Recipient = "support@"
	if page, err := store.QueryThreadPage(ctx, q); err != nil || page.Total != 0 {
		t.Fatalf("filters matched across messages: %+v, %v", page, err)
	}
}

func TestOldestFirstCursorsWithEqualDates(t *testing.T) {
	ctx := context.Background()
	store, err := OpenStore(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if err := store.PutAccount(ctx, Account{ID: "a", Protocol: "imap"}); err != nil {
		t.Fatal(err)
	}
	base := time.Now().UTC()
	for i, id := range []string{"one", "two", "three"} {
		_, err := store.PutMessages(ctx, []Message{{AccountID: "a", FolderID: "mail", RemoteID: id, ThreadID: id,
			Subject: id, Date: base.Add(time.Duration(i/2) * time.Hour)}})
		if err != nil {
			t.Fatal(err)
		}
	}
	for _, threads := range []bool{false, true} {
		query := func(q MessageQuery) (string, string, error) {
			if threads {
				page, err := store.QueryThreadPage(ctx, q)
				if err != nil {
					return "", "", err
				}
				if len(page.Threads) != 1 {
					t.Fatalf("unexpected thread page: %+v", page)
				}
				return page.Threads[0].Subject, page.NextCursor, nil
			}
			page, err := store.QueryMessages(ctx, q)
			if err != nil {
				return "", "", err
			}
			if len(page.Messages) != 1 {
				t.Fatalf("unexpected message page: %+v", page)
			}
			return page.Messages[0].Subject, page.NextCursor, nil
		}
		q := MessageQuery{Limit: 1, OldestFirst: true}
		seen := map[string]bool{}
		for i := 0; i < 3; i++ {
			subject, cursor, err := query(q)
			if err != nil || seen[subject] || (subject == "three") != (i == 2) || (cursor == "") != (i == 2) {
				t.Fatalf("page %d: %q, cursor %q, err %v", i, subject, cursor, err)
			}
			seen[subject] = true
			q.Cursor = cursor
			if i == 0 {
				reversed := q
				reversed.OldestFirst = false
				if _, _, err := query(reversed); !errors.Is(err, ErrInvalid) {
					t.Fatalf("reversed sort accepted cursor: %v", err)
				}
			}
		}
	}
}

func TestAttachmentFilterLeavesEmbeddedPicturesOut(t *testing.T) {
	ctx := context.Background()
	store, err := OpenStore(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if err := store.PutAccount(ctx, Account{ID: "a", Protocol: "gmail"}); err != nil {
		t.Fatal(err)
	}
	picture := Attachment{ID: "pixel", Filename: "pixel.png", Inline: true}
	file := Attachment{ID: "pdf", Filename: "file.pdf"}
	var messages []Message
	for _, m := range []Message{
		{RemoteID: "nothing"},
		{RemoteID: "count only", AttachmentCount: 1},
		{RemoteID: "files only", Attachments: []Attachment{file}},
		{RemoteID: "picture only", Attachments: []Attachment{picture}},
		{RemoteID: "hydrated picture", AttachmentCount: 1, Attachments: []Attachment{picture}},
		{RemoteID: "picture and file", AttachmentCount: 2, Attachments: []Attachment{picture, file}},
	} {
		m.AccountID, m.FolderID, m.ThreadID, m.Subject = "a", "mail", m.RemoteID, m.RemoteID
		messages = append(messages, m)
	}
	if _, err := store.PutMessages(ctx, messages); err != nil {
		t.Fatal(err)
	}
	page, err := store.QueryThreadPage(ctx, MessageQuery{HasAttachments: true})
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, thread := range page.Threads {
		got = append(got, thread.Subject)
	}
	slices.Sort(got)
	if want := []string{"count only", "files only", "picture and file"}; !slices.Equal(got, want) || page.Total != len(want) {
		t.Fatalf("attachment filter matched %q, total %d", got, page.Total)
	}
}
