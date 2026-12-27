package mailer

import (
	"context"
	"errors"
	"fmt"
	"io"
	"strings"
	"testing"
	"time"
)

type auditThreadAdapter struct {
	coreTestAdapter
	read   func(context.Context) (Message, error)
	moveTo string
}

func (a *auditThreadAdapter) Read(ctx context.Context, _, _ string) (Message, error) {
	return a.read(ctx)
}
func (a *auditThreadAdapter) Mutate(_ context.Context, _, _ string, mu Mutation) error {
	a.mutates++
	if a.moveTo != "" {
		*mu.imapMove = a.moveTo
	}
	return nil
}

func TestThreadAuthorizationAndMetadataOnlyActions(t *testing.T) {
	ctx := context.Background()
	account := Account{ID: "test:mail", Source: "email", Protocol: "gmail_api", Capabilities: []string{"read", "read_state"}}
	reads, resolves := 0, 0
	adapter := &auditThreadAdapter{read: func(context.Context) (Message, error) { reads++; return Message{}, ErrNotFound }}
	s, store := newCoreTestService(t, account, adapter)
	if err := s.UpdateSettings(ctx, Settings{Enabled: true}); err != nil {
		t.Fatal(err)
	}
	s.opts.LookupSource = func(context.Context, string) (Account, error) { return account, nil }
	s.opts.ResolveAdapter = func(context.Context, string) (Adapter, Account, error) { resolves++; return adapter, account, nil }
	var batch []Message
	for i := range 40 {
		m := Message{AccountID: account.ID, FolderID: "inbox", RemoteID: fmt.Sprint(i + 1), ThreadID: "conversation", Date: time.Now().Add(time.Duration(i) * time.Minute), Unread: i == 1}
		if i == 0 {
			m.Text = "cached"
			m.Starred = true
			m.SnoozedUntil = time.Now().Add(time.Hour)
		}
		batch = append(batch, m)
	}
	saved, err := store.PutMessages(ctx, batch)
	if err != nil {
		t.Fatal(err)
	}
	id := saved[0].ThreadID
	if _, err := s.ThreadActions(ctx, id, "invalid"); !errors.Is(err, ErrInvalid) {
		t.Fatal(err)
	}
	rows, err := s.ThreadActions(ctx, id, MutationRead)
	if err != nil || len(rows) != 40 || rows[0].Text != "" || resolves != 0 {
		t.Fatalf("metadata rows=%d, resolves=%d, err=%v", len(rows), resolves, err)
	}
	if err := s.MarkRead(ctx, id, true); err != nil || reads != 0 || adapter.mutates != 1 {
		t.Fatalf("mark read=%v, reads=%d, mutations=%d", err, reads, adapter.mutates)
	}
	resolves = 0
	thread, err := s.GetThread(ctx, id)
	if err != nil || len(thread.Messages) != 40 || thread.Messages[0].Text != "cached" || thread.Messages[1].ReadError != "message_unavailable" || reads != 39 || resolves != 1 || !thread.Starred || thread.SnoozedUntil.IsZero() {
		t.Fatalf("partial thread size=%d, reads=%d, resolves=%d, err=%v", len(thread.Messages), reads, resolves, err)
	}
	page, err := store.QueryThreadPage(ctx, MessageQuery{AccountID: account.ID})
	if err != nil || len(page.Threads) != 1 || !page.Threads[0].Starred || !page.Threads[0].SnoozedUntil.Equal(thread.SnoozedUntil) {
		t.Fatalf("aggregate mismatch: %v", err)
	}
	denied := func(want error) {
		t.Helper()
		thread, err := s.GetThread(ctx, id)
		if !errors.Is(err, want) || len(thread.Messages) != 0 {
			t.Fatalf("wanted %v, got %v with %d messages", want, err, len(thread.Messages))
		}
	}
	adapter.read = func(context.Context) (Message, error) {
		account.Capabilities = []string{"send"}
		return Message{Text: "revoked"}, nil
	}
	denied(ErrCapability)
	if current, err := store.GetMessage(ctx, saved[1].ID); err != nil || current.Text != "" {
		t.Fatal("revoked content persisted", err)
	}
	denied(ErrCapability)
	account.Disabled = true
	denied(ErrDisabled)
	account.Disabled = false
	account.Capabilities = []string{"read"}
	if err := s.Disconnect(ctx, account.ID); err != nil {
		t.Fatal(err)
	}
	denied(ErrNotFound)
}

func TestAttachmentOwnershipAndSentReclamation(t *testing.T) {
	for _, outcome := range []string{"removed", "confirmed", "copy_failed", "unknown"} {
		t.Run(outcome, func(t *testing.T) {
			ctx := context.Background()
			f := newOutboxFixture(t, ":memory:")
			f.service.blobs.maxTotal = 4
			d, err := f.service.SaveDraft(ctx, Draft{AccountID: f.account.ID, To: []string{"to@example.test"}, Subject: "keep history", Text: "content"})
			if err != nil {
				t.Fatal(err)
			}
			d, err = f.service.AddDraftAttachment(ctx, d.ID, d.Revision, "überblick.txt", "text/plain", strings.NewReader("abcd"))
			if err != nil {
				t.Fatal(err)
			}
			blob := d.Attachments[0]
			d.Attachments = []Attachment{blob, blob}
			if _, err = f.service.SaveDraft(ctx, d); !errors.Is(err, ErrInvalid) {
				t.Fatal("duplicate reference", err)
			}
			d.Attachments = []Attachment{{ID: blob.ID, Filename: "fake", Size: 1, ContentType: "application/unknown", Inline: true, ContentID: "logo@example.test"}}
			d, err = f.service.SaveDraft(ctx, d)
			if err != nil || d.Attachments[0].Size != 4 || d.Attachments[0].ContentType != blob.ContentType || d.Attachments[0].Filename != blob.Filename || !d.Attachments[0].Inline {
				t.Fatal("non-canonical attachment", err)
			}
			if outcome == "removed" {
				d.Attachments = nil
				if _, err = f.service.SaveDraft(ctx, d); err != nil {
					t.Fatal(err)
				}
			} else {
				f.adapter.result = SendResult{Confirmed: outcome != "unknown"}
				if outcome == "copy_failed" {
					f.adapter.appendErr = io.ErrUnexpectedEOF
				}
				job, err := f.service.QueueSend(ctx, SendRequest{DraftID: d.ID, Revision: d.Revision, Timezone: "UTC"})
				if err != nil {
					t.Fatal(err)
				}
				if _, err = f.store.db.Exec("UPDATE mailer_outbox SET send_at=1 WHERE id=?", job.ID); err != nil {
					t.Fatal(err)
				}
				f.service.dispatchDue(ctx)
				if f.adapter.sendCalls != 1 {
					t.Fatal("send calls", f.adapter.sendCalls)
				}
			}
			keep := outcome == "copy_failed" || outcome == "unknown"
			got, err := f.store.GetDraft(ctx, d.ID)
			if err != nil || got.Subject != d.Subject || got.Text != d.Text || (len(got.Attachments) > 0) != keep || f.store.BlobOwnedBy(ctx, blob.ID, "draft", d.ID) != keep {
				t.Fatalf("history or ownership mismatch, files=%d, error=%v", len(got.Attachments), err)
			}
			next, err := f.service.SaveDraft(ctx, Draft{AccountID: f.account.ID, Text: "next"})
			if err != nil {
				t.Fatal(err)
			}
			_, err = f.service.AddDraftAttachment(ctx, next.ID, next.Revision, "second.txt", "text/plain", strings.NewReader("abcd"))
			if keep && !errors.Is(err, ErrStorageFull) || !keep && err != nil {
				t.Fatal("quota after reclamation", err)
			}
		})
	}
}

func TestSendOnlyOutboxAndCorruptSnapshot(t *testing.T) {
	f := newOutboxFixture(t, ":memory:")
	f.account.Capabilities = []string{"send"}
	ctx := context.Background()
	first := f.queueDue(t)
	jobs, err := f.service.ListOutbox(ctx)
	if err != nil || len(jobs) != 1 {
		t.Fatalf("send-only list %d %v", len(jobs), err)
	}
	if err = f.service.CancelSend(ctx, first.ID); err != nil {
		t.Fatal(err)
	}
	bad := f.queueDue(t)
	if _, err = f.store.db.Exec("UPDATE mailer_outbox SET body=x'00' WHERE id=?", bad.ID); err != nil {
		t.Fatal(err)
	}
	f.service.dispatchDue(ctx)
	if item := outboxItem(t, f.store, bad.ID); item.Status != "failed" || item.Error != "invalid_snapshot" || f.adapter.sendCalls != 0 {
		t.Fatal(item.Status, item.Error)
	}
	if _, err = f.service.RetrySend(ctx, bad.ID); err == nil {
		t.Fatal("corrupt snapshot retried")
	}
	f.adapter.result = SendResult{Confirmed: true}
	next := f.queueDue(t)
	f.service.dispatchDue(ctx)
	if item := outboxItem(t, f.store, next.ID); item.Status != "sent" {
		t.Fatal(item.Status, item.Error)
	}
}

type stalledMailAdapter struct {
	coreTestAdapter
	started chan struct{}
	release chan struct{}
}

func (a *stalledMailAdapter) Send(ctx context.Context, _ Outgoing) (SendResult, error) {
	if _, ok := ctx.Deadline(); !ok {
		return SendResult{}, errors.New("missing deadline")
	}
	close(a.started)
	select {
	case <-ctx.Done():
		return SendResult{}, ctx.Err()
	case <-a.release:
		return SendResult{Confirmed: true}, nil
	}
}

func TestOutboxStalledAccountDoesNotDelayAnother(t *testing.T) {
	f := newOutboxFixture(t, ":memory:")
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	slow := &stalledMailAdapter{started: make(chan struct{}), release: make(chan struct{})}
	other := *f.account
	other.ID = "email:other"
	f.adapter.result = SendResult{Confirmed: true}
	f.service.opts.ListSources = func(context.Context) ([]Account, error) { return []Account{*f.account, other}, nil }
	f.service.opts.ResolveAdapter = func(_ context.Context, id string) (Adapter, Account, error) {
		if id == other.ID {
			return f.adapter, other, nil
		}
		return slow, *f.account, nil
	}
	if err := f.service.Connect(ctx, other.ID); err != nil {
		t.Fatal(err)
	}
	first := f.queueDue(t)
	blocked := f.queueDue(t)
	g := *f
	g.account = &other
	next := g.queueDue(t)
	done := make(chan struct{})
	go func() { defer close(done); f.service.dispatchDue(ctx) }()
	select {
	case <-slow.started:
	case <-ctx.Done():
		t.Fatal("first sender did not start")
	}
	f.service.dispatchDue(ctx)
	close(slow.release)
	<-done
	if ctx.Err() != nil || outboxItem(t, f.store, first.ID).Status != "sent" || outboxItem(t, f.store, blocked.ID).Status != "scheduled" || outboxItem(t, f.store, next.ID).Status != "sent" {
		t.Fatal("account sequencing", ctx.Err())
	}
}

func TestPOP3StableUIDLsSkipExistingMessages(t *testing.T) {
	var cursor string
	for n := 1; n <= 3; n++ {
		count := 1
		if n == 3 {
			count++
		}
		raw := []byte("From: sender@example.test\r\n\r\nhello\r\n")
		a, commands, done := newPOP3Fixture(t, [][]byte{raw, raw}[:count], true, nil)
		page, err := a.Sync(context.Background(), "", cursor)
		if err != nil {
			t.Fatal(err)
		}
		if err := <-done; err != nil && !errors.Is(err, io.EOF) {
			t.Fatal(err)
		}
		retrieved := 0
		for _, cmd := range drainCommands(commands) {
			if strings.HasPrefix(cmd, "RETR ") {
				retrieved++
			}
		}
		want := 1
		if n == 2 {
			want = 0
		}
		if len(page.Messages) != want || retrieved != want || page.NextCursor == "" {
			t.Fatalf("pass %d, messages=%d retrievals=%d", n, len(page.Messages), retrieved)
		}
		cursor = page.NextCursor
	}
}

func TestSyncValidityResetWithAndWithoutCursor(t *testing.T) {
	for _, tc := range []struct {
		cursor string
		reset  bool
		calls  int
	}{{"", false, 1}, {"legacy", false, 2}, {"encoded", true, 1}} {
		t.Run("cursor-"+tc.cursor, func(t *testing.T) {
			ctx := context.Background()
			account := Account{ID: "email:reset", Source: "email", Protocol: "imap", Capabilities: []string{"read"}}
			adapter := &snapshotReviewAdapter{
				coreTestAdapter: coreTestAdapter{account: account},
				folder:          Folder{ID: "INBOX", Name: "Inbox", Kind: "inbox"},
				page: SyncResult{UIDValidity: 2, ResetSnapshot: tc.reset, RemoteSnapshotComplete: true, NextCursor: "fresh",
					Messages: []Message{{RemoteID: "2:9", Subject: "replacement"}}},
			}
			s, store := newCoreTestService(t, account, adapter)
			if err := s.UpdateSettings(ctx, Settings{Enabled: true}); err != nil {
				t.Fatal(err)
			}
			if err := store.PutFolders(ctx, account.ID, []Folder{adapter.folder}); err != nil {
				t.Fatal(err)
			}
			if err := store.SetCursor(ctx, account.ID, "INBOX", tc.cursor); err != nil {
				t.Fatal(err)
			}
			if err := store.SetCursorValidity(ctx, account.ID, "INBOX", 1); err != nil {
				t.Fatal(err)
			}
			s.syncing.Store(account.ID, struct{}{})
			if err := s.SyncAccount(ctx, account.ID); !errors.Is(err, ErrConflict) || adapter.calls != 0 {
				t.Fatal("overlap", err)
			}
			s.syncing.Delete(account.ID)
			s.syncing.Store("email:another", struct{}{})
			if err := s.SyncAccount(ctx, account.ID); err != nil {
				t.Fatal(err)
			}
			if cursor, err := store.Cursor(ctx, account.ID, "INBOX"); err != nil || cursor != "fresh" || adapter.calls != tc.calls {
				t.Fatalf("cursor=%q err=%v calls=%d want %d", cursor, err, adapter.calls, tc.calls)
			}
		})
	}
}

func TestRulePreviewFiltersBeforeReadAndDoesNotPersist(t *testing.T) {
	ctx := context.Background()
	account := Account{ID: "email:rule", Source: "email", Protocol: "imap", ReadOnly: true, Capabilities: []string{"read"}}
	reads := 0
	adapter := &auditThreadAdapter{read: func(context.Context) (Message, error) {
		reads++
		return Message{Subject: "match", Text: "details", Attachments: []Attachment{{Inline: true}}}, nil
	}}
	s, store := newCoreTestService(t, account, adapter)
	if err := s.UpdateSettings(ctx, Settings{Enabled: true}); err != nil {
		t.Fatal(err)
	}
	messages, err := store.PutMessages(ctx, []Message{
		{AccountID: account.ID, FolderID: "INBOX", RemoteID: "1:1", Subject: "ignored"},
		{AccountID: account.ID, FolderID: "INBOX", RemoteID: "1:2", Subject: "match"},
	})
	if err != nil {
		t.Fatal(err)
	}
	rule := Rule{Name: "local preview", AccountID: account.ID,
		Conditions: []RuleCondition{{Field: "body", Operator: "contains", Value: "details"}, {Field: "subject", Operator: "equals", Value: "match"}, {Field: "has_attachments", Operator: "equals", Value: "false"}},
		Actions:    []RuleAction{{Kind: MutationRead}}}
	results, err := s.PreviewRule(ctx, rule, []string{messages[0].ID, messages[1].ID})
	if err != nil || len(results) != 2 || results[0].Matches || !results[1].Matches || reads != 1 || adapter.mutates != 0 {
		t.Fatal(results, err, reads)
	}
	if m, err := store.GetMessage(ctx, messages[1].ID); err != nil || m.Text != "" {
		t.Fatal("persisted preview", err)
	}
	for _, action := range []RuleAction{{Kind: MutationMove}, {Kind: "snooze", SnoozeUntil: time.Now().Add(-time.Hour)}} {
		rule.Actions[0] = action
		if validateRule(rule) == nil {
			t.Fatal("accepted invalid action", action)
		}
	}
}

func BenchmarkMailerHydrateIndexedMailbox(b *testing.B) {
	ctx := context.Background()
	store, err := OpenStore(":memory:")
	if err != nil {
		b.Fatal(err)
	}
	defer store.Close()
	var sample Message
	body := strings.Repeat("x", 8192)
	for page := range 50 {
		var batch []Message
		for i := range 100 {
			batch = append(batch, Message{AccountID: "test:mail", FolderID: "inbox", RemoteID: fmt.Sprint(100*page + i), Text: body, Date: time.Now()})
		}
		created, err := store.PutMessages(ctx, batch)
		if err != nil {
			b.Fatal(err)
		}
		sample = created[0]
	}
	b.ResetTimer()
	for b.Loop() {
		if _, err := store.MergeMessageContent(ctx, sample, 128<<20); err != nil {
			b.Fatal(err)
		}
	}
}
