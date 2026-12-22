package server

import (
	"context"
	"encoding/json"
	"net/http"
	"reflect"
	"testing"
	"time"

	"aurago/internal/mailer"
)

func TestMailerHTTPListFieldsAndStateCounts(t *testing.T) {
	s, adapter := newMailerHTTPTestServer(t)
	day := time.Date(2026, 3, 1, 9, 0, 0, 0, time.UTC)
	adapter.messages = []mailer.Message{
		{RemoteID: "1", ThreadID: "t1", Subject: "Report", From: "Ana", Date: day, Unread: true,
			Labels: []string{"work", "l1", "l2"},
			Attachments: []mailer.Attachment{
				{ID: "old", Filename: "old.pdf", ContentType: "application/pdf", Size: 11},
				{ID: "older", Filename: "older.txt", ContentType: "text/plain", Size: 12},
			}},
		{RemoteID: "2", ThreadID: "t1", Subject: "Re: Report", From: "Bob", Date: day.Add(time.Hour), Unread: true,
			Labels: []string{"work", "l3", "l4", "l5", "l6", "l7", "l8"},
			Attachments: []mailer.Attachment{
				{ID: "logo", Filename: "logo.png", ContentType: "image/png", Size: 5, ContentID: "logo", Inline: true},
				{ID: "noname", ContentType: "application/octet-stream", Size: 6},
				{ID: "new", Filename: "new.csv", ContentType: "text/csv", Size: 21},
				{ID: "new2", Filename: "new2.csv", ContentType: "text/csv", Size: 22},
			}},
		{RemoteID: "3", ThreadID: "t2", Subject: "Plain", From: "Cem", Date: day.Add(-time.Hour)},
		// An embedded picture alone is not an attachment, even once hydrated.
		{RemoteID: "4", ThreadID: "t3", Subject: "Newsletter", From: "Dee", Date: day.Add(-2 * time.Hour), AttachmentCount: 1,
			Attachments: []mailer.Attachment{{ID: "pixel", Filename: "pixel.png", ContentType: "image/png", Size: 4, ContentID: "pixel", Inline: true}}},
	}
	if err := s.Mailer.SyncAccount(context.Background(), "fixture"); err != nil {
		t.Fatal(err)
	}

	w := mailerHTTPRequest(s, http.MethodGet, "threads?view=inbox", "")
	var page struct {
		Items []map[string]json.RawMessage
	}
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &page) != nil || len(page.Items) != 3 {
		t.Fatalf("list: %d %s", w.Code, w.Body)
	}
	item, err := json.Marshal(page.Items[0])
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("item: %s", item)
	for i, want := range []map[string]string{
		{
			"unread_count":       `2`,
			"conversation_count": `2`,
			"attachment_count":   `5`,
			"labels":             `["work","l1","l2","l3","l4","l5","l6","l7"]`,
			"attachments":        `[{"content_type":"text/csv","filename":"new.csv","size":21},{"content_type":"text/csv","filename":"new2.csv","size":22},{"content_type":"application/pdf","filename":"old.pdf","size":11}]`,
		},
		{"unread_count": `0`, "attachment_count": `0`, "labels": `[]`, "attachments": `[]`},
		{"attachment_count": `0`, "attachments": `[]`},
	} {
		for key, expected := range want {
			var got, wanted any
			if err := json.Unmarshal(page.Items[i][key], &got); err != nil {
				t.Fatalf("item %d has no %s: %v", i, key, err)
			}
			if err := json.Unmarshal([]byte(expected), &wanted); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(got, wanted) {
				t.Errorf("item %d %s = %s, want %s", i, key, page.Items[i][key], expected)
			}
		}
	}

	w = mailerHTTPRequest(s, http.MethodGet, "threads/fixture:t1", "")
	var opened mailer.Thread
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &opened) != nil || opened.ConversationCount != 2 || len(opened.Messages) != 2 {
		t.Fatalf("opened thread: %d %s", w.Code, w.Body)
	}

	w = mailerHTTPRequest(s, http.MethodGet, "state", "")
	var state struct {
		Counts json.RawMessage `json:"counts"`
	}
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &state) != nil {
		t.Fatalf("state: %d %s", w.Code, w.Body)
	}
	t.Logf("counts: %s", state.Counts)
	var counts mailer.ThreadCounts
	want := mailer.ThreadCounts{Folders: map[string]map[string]int{"fixture": {"inbox": 1}}, InboxUnread: 1}
	if err := json.Unmarshal(state.Counts, &counts); err != nil || !reflect.DeepEqual(counts, want) {
		t.Fatalf("counts = %s, %v", state.Counts, err)
	}

	// A disabled account leaves the counts.
	if err := s.Mailer.SetAccountSettings(context.Background(), "fixture", mailer.AccountSettings{Disabled: true}); err != nil {
		t.Fatal(err)
	}
	disabled, err := s.Mailer.ThreadCounts(context.Background(), time.Now())
	if err != nil || disabled.Folders == nil || len(disabled.Folders) != 0 || disabled.InboxUnread != 0 {
		t.Fatalf("disabled account counts = %+v, %v", disabled, err)
	}
}
