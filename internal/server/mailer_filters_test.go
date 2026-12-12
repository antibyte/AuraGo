package server

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"aurago/internal/mailer"
)

func TestMailerHTTPThreadFilters(t *testing.T) {
	s, adapter := newMailerHTTPTestServer(t)
	day := time.Date(2026, 3, 29, 0, 0, 0, 0, time.FixedZone("CET", 3600))
	adapter.messages = []mailer.Message{
		{RemoteID: "1", Subject: "Report", From: "Ana", To: []string{"dev@example.test"}, Date: day, AttachmentCount: 1, Unread: true, Starred: true},
		{RemoteID: "2", Subject: "Report after midnight", From: "Ana", To: []string{"dev@example.test"}, Date: day.Add(23 * time.Hour), AttachmentCount: 1, Unread: true, Starred: true},
	}
	if err := s.Mailer.SyncAccount(context.Background(), "fixture"); err != nil {
		t.Fatal(err)
	}
	s.Cfg.VirtualDesktop.ReadOnly = true
	path := "threads?view=inbox&sender=ana&recipient=dev&subject=report&unread=true&starred=true&has_attachments=true&sort=oldest"
	w := mailerHTTPRequest(s, http.MethodGet, path+"&since=2026-03-28T23:00:00Z&before=2026-03-29T22:00:00Z", "")
	var page struct {
		Items []struct{ Subject string }
		Total int
		Scope string `json:"search_scope"`
	}
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &page) != nil || page.Total != 1 || page.Scope != "local" ||
		len(page.Items) != 1 || page.Items[0].Subject != "Report" || len(adapter.mutations) != 0 {
		t.Fatalf("unexpected filtered inbox: %d %s", w.Code, w.Body)
	}
	for _, params := range []string{"remote=true&sender=ana", "remote=true&has_attachments=true", "sort=bogus", "before=bad",
		"since=3000-01-01T00:00:00Z", "since=2026-01-02T00:00:00Z&before=2026-01-01T00:00:00Z", "subject=" + strings.Repeat("x", 1025)} {
		if w := mailerHTTPRequest(s, http.MethodGet, "threads?"+params, ""); w.Code != http.StatusBadRequest {
			t.Errorf("expected 400, got %d: %s", w.Code, w.Body)
		}
	}
}
