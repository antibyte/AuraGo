package mailer

import (
	"context"
	"fmt"
	"reflect"
	"slices"
	"testing"
	"time"
)

func factsStore(t *testing.T) *Store {
	t.Helper()
	store, err := OpenStore(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	for _, id := range []string{"a", "b"} {
		if err := store.PutAccount(context.Background(), Account{ID: id, Protocol: "imap"}); err != nil {
			t.Fatal(err)
		}
		if err := store.PutFolders(context.Background(), id, []Folder{{ID: "in", Name: "Inbox", Kind: "inbox"}, {ID: "old", Name: "Old", Kind: "archive"}}); err != nil {
			t.Fatal(err)
		}
	}
	return store
}

// pagedThreads walks every cursor page and returns the threads in order.
func pagedThreads(t *testing.T, store *Store, q MessageQuery) []string {
	t.Helper()
	q.Limit = 2
	var ids []string
	for {
		page, err := store.QueryThreadPage(context.Background(), q)
		if err != nil {
			t.Fatal(err)
		}
		for _, thread := range page.Threads {
			ids = append(ids, thread.ID)
		}
		if page.NextCursor == "" {
			if page.Total != len(ids) {
				t.Fatalf("total %d for %d threads of %+v", page.Total, len(ids), q)
			}
			return ids
		}
		q.Cursor = page.NextCursor
	}
}

// storedThreads answers the same query from the stored bodies alone, with the
// conditions used before the facts existed. A damaged body matches neither.
func storedThreads(t *testing.T, store *Store, q MessageQuery) []string {
	t.Helper()
	rest := q
	rest.HasAttachments, rest.Recipient = false, ""
	where, args := messageWhere(rest, false)
	if q.HasAttachments {
		where += ` AND CASE WHEN json_valid(CAST(m.body AS TEXT)) THEN max(coalesce(json_extract(CAST(m.body AS TEXT),'$.attachment_count'),0),coalesce(json_array_length(CAST(m.body AS TEXT),'$.attachments'),0))
>(SELECT count(*) FROM json_each(CAST(m.body AS TEXT),'$.attachments') a WHERE json_extract(a.value,'$.inline')=1) ELSE 0 END`
	}
	if q.Recipient != "" {
		where += ` AND CASE WHEN json_valid(CAST(m.body AS TEXT)) THEN EXISTS (SELECT 1 FROM json_each(CAST(m.body AS TEXT),'$.to') WHERE value LIKE ?)
OR EXISTS (SELECT 1 FROM json_each(CAST(m.body AS TEXT),'$.cc') WHERE value LIKE ?) ELSE 0 END`
		args = append(args, "%"+q.Recipient+"%", "%"+q.Recipient+"%")
	}
	direction := "DESC"
	if q.OldestFirst {
		direction = "ASC"
	}
	rows, err := store.db.Query("SELECT m.thread_id FROM mailer_messages m WHERE "+where+" GROUP BY m.account_id,m.thread_id ORDER BY MAX(m.date) "+direction+",m.account_id,m.thread_id", args...)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	return ids
}

func TestAttachmentAndRecipientFiltersMatchStoredMailWhileFactsAreFilled(t *testing.T) {
	ctx := context.Background()
	store := factsStore(t)
	now := time.Now().UTC().Add(-48 * time.Hour)
	file := Attachment{ID: "f", Filename: "a.pdf"}
	picture := Attachment{ID: "p", Filename: "logo.png", Inline: true}
	var messages []Message
	for i := range 36 {
		m := Message{AccountID: []string{"a", "b"}[i%2], FolderID: []string{"in", "in", "old"}[i%3], RemoteID: fmt.Sprint(i),
			ThreadID: fmt.Sprintf("t%d", i/2), Subject: fmt.Sprint("subject ", i%4), From: "sender@example.test",
			To: []string{fmt.Sprintf("r%d@example.test", i%5), "Me <me@example.test>"}, Date: now.Add(time.Duration(i) * time.Minute), Unread: i%4 == 0}
		if i%7 == 0 {
			m.CC = []string{"Boss@example.test"}
		}
		switch i % 6 {
		case 0:
			m.AttachmentCount = 1
		case 1:
			m.Attachments = []Attachment{picture, file}
		case 2:
			m.Attachments, m.AttachmentCount = []Attachment{picture}, 1
		case 3:
			m.Attachments = []Attachment{file}
		}
		if i == 9 {
			m.To, m.CC = nil, nil
		}
		messages = append(messages, m)
	}
	if _, err := store.PutMessages(ctx, messages); err != nil {
		t.Fatal(err)
	}
	// Damaged mail with files and recipients: left out of both filters.
	if _, err := store.db.Exec(`UPDATE mailer_messages SET body=substr(body,1,length(body)-5) WHERE remote_id IN ('13','18')`); err != nil {
		t.Fatal(err)
	}
	// Rows as an older version left them, without facts.
	if _, err := store.db.Exec(`DELETE FROM mailer_message_facts`); err != nil {
		t.Fatal(err)
	}

	queries := []MessageQuery{
		{HasAttachments: true}, {HasAttachments: true, View: "inbox", OldestFirst: true}, {HasAttachments: true, Unread: true},
		{Recipient: "r1@"}, {Recipient: "boss@", AccountID: "a"}, {Recipient: "me@", View: "inbox"}, {Recipient: "example.test", FolderID: "old"},
		{HasAttachments: true, Recipient: "r", Query: "subject 1"}, {Recipient: "nobody"},
	}
	check := func(phase string) {
		t.Helper()
		for _, q := range queries {
			q.AllowedAccountIDs = []string{"a", "b"}
			want, got := storedThreads(t, store, q), pagedThreads(t, store, q)
			if !slices.Equal(got, want) {
				t.Fatalf("%s %+v: got %v, want %v", phase, q, got, want)
			}
		}
	}
	check("before")
	if found, _, err := store.fillFactsBatch(ctx, 0, 11); err != nil || found != 11 {
		t.Fatalf("first batch = %d, %v", found, err)
	}
	check("during")
	if err := store.FillMessageFacts(ctx); err != nil || !store.factsComplete.Load() {
		t.Fatalf("fill: %v", err)
	}
	check("after")

	var missing, damaged int
	if err := store.db.QueryRow(`SELECT count(*) FROM mailer_messages m WHERE NOT EXISTS (SELECT 1 FROM mailer_message_facts f WHERE f.message_id=m.id)`).Scan(&missing); err != nil {
		t.Fatal(err)
	}
	if err := store.db.QueryRow(`SELECT count(*) FROM mailer_message_facts f JOIN mailer_messages m ON m.id=f.message_id WHERE m.remote_id IN ('13','18') AND f.has_files=0 AND f.recipients=char(31)`).Scan(&damaged); err != nil {
		t.Fatal(err)
	}
	if missing != 0 || damaged != 2 {
		t.Fatalf("missing %d, damaged %d", missing, damaged)
	}
}

func TestMessageFactsFollowEveryWriteAndDelete(t *testing.T) {
	ctx := context.Background()
	store := factsStore(t)
	facts := func() map[string]string {
		t.Helper()
		rows, err := store.db.Query(`SELECT coalesce(m.remote_id,'orphan '||f.message_id),f.has_files,f.recipients FROM mailer_message_facts f LEFT JOIN mailer_messages m ON m.id=f.message_id`)
		if err != nil {
			t.Fatal(err)
		}
		defer rows.Close()
		got := map[string]string{}
		for rows.Next() {
			var remote, recipients string
			var files int
			if err := rows.Scan(&remote, &files, &recipients); err != nil {
				t.Fatal(err)
			}
			got[remote] = fmt.Sprint(files, " ", recipients)
		}
		return got
	}
	want := func(step string, expected map[string]string) {
		t.Helper()
		if got := facts(); !reflect.DeepEqual(got, expected) {
			t.Fatalf("%s: facts = %q, want %q", step, got, expected)
		}
	}
	message := func(remote, folder, to string) Message {
		return Message{AccountID: "a", FolderID: folder, RemoteID: remote, ThreadID: remote, Subject: remote, To: []string{to}, Date: time.Now()}
	}
	put := func(messages ...Message) {
		t.Helper()
		if _, err := store.PutMessages(ctx, messages); err != nil {
			t.Fatal(err)
		}
	}
	put(message("1", "in", "x@y"), message("2", "in", "x@y"), message("3", "old", "x@y"), message("4", "in", "x@y"))
	want("insert", map[string]string{"1": "0 x@y\x1f", "2": "0 x@y\x1f", "3": "0 x@y\x1f", "4": "0 x@y\x1f"})

	changed := message("1", "in", "new@y")
	changed.Attachments, changed.CC = []Attachment{{ID: "f", Filename: "a.pdf"}}, []string{"c@y"}
	put(changed)
	want("upsert", map[string]string{"1": "1 new@y\x1fc@y", "2": "0 x@y\x1f", "3": "0 x@y\x1f", "4": "0 x@y\x1f"})

	var id string
	if err := store.db.QueryRow("SELECT id FROM mailer_messages WHERE remote_id='1'").Scan(&id); err != nil {
		t.Fatal(err)
	}
	if err := store.DeleteMessage(ctx, id); err != nil {
		t.Fatal(err)
	}
	want("delete message", map[string]string{"2": "0 x@y\x1f", "3": "0 x@y\x1f", "4": "0 x@y\x1f"})
	if err := store.DeleteRemoteMessages(ctx, "a", "in", []string{"2"}); err != nil {
		t.Fatal(err)
	}
	want("delete remote", map[string]string{"3": "0 x@y\x1f", "4": "0 x@y\x1f"})
	if err := store.DeleteFolderMessages(ctx, "a", "old"); err != nil {
		t.Fatal(err)
	}
	want("delete folder", map[string]string{"4": "0 x@y\x1f"})
	if err := store.BeginRemoteSnapshot(ctx, "a", "in"); err != nil {
		t.Fatal(err)
	}
	if err := store.FinishRemoteSnapshot(ctx, "a", "in"); err != nil {
		t.Fatal(err)
	}
	want("snapshot", map[string]string{})
}

func TestOddAttachmentEntryDoesNotKeepMailFromBeingStored(t *testing.T) {
	ctx := context.Background()
	store := factsStore(t)
	stored, err := store.PutMessages(ctx, []Message{{AccountID: "a", FolderID: "in", RemoteID: "1", ThreadID: "t", From: "sender@example.test", Date: time.Now()}})
	if err != nil {
		t.Fatal(err)
	}
	for body, want := range map[string]int{
		`{"attachments":["a.pdf"]}`:               1,
		`{"attachments":[null,7],"to":"x"}`:       1,
		`{"attachments":[{"inline":true}]}`:       0,
		`{"attachments":"x","to":{"a":["b",{}]}}`: 0,
		`[]`: 0,
		`7`:  0,
		`{`:  0,
	} {
		if _, err := store.db.Exec("UPDATE mailer_messages SET body=? WHERE id=?", []byte(body), stored[0].ID); err != nil {
			t.Fatalf("store body %s: %v", body, err)
		}
		facts := func(step string) {
			t.Helper()
			var got int
			if err := store.db.QueryRow("SELECT has_files FROM mailer_message_facts").Scan(&got); err != nil || got != want {
				t.Errorf("%s, body %s: has files %d, want %d (%v)", step, body, got, want, err)
			}
		}
		facts("written")
		if _, err := store.db.Exec("DELETE FROM mailer_message_facts"); err != nil {
			t.Fatal(err)
		}
		store.factsComplete.Store(false)
		where, args := messageWhere(MessageQuery{HasAttachments: true}, false)
		var found int
		if err := store.db.QueryRow("SELECT count(*) FROM mailer_messages m WHERE "+where, args...).Scan(&found); err != nil || found != want {
			t.Errorf("filter before filling, body %s: found %d, want %d (%v)", body, found, want, err)
		}
		if err := store.FillMessageFacts(ctx); err != nil {
			t.Fatalf("fill body %s: %v", body, err)
		}
		facts("filled")
	}
}
