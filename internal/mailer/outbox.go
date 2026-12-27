package mailer

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"time"
	_ "time/tzdata" // Scheduled mail must resolve IANA zones on portable installations.
)

func (s *Service) ListOutbox(ctx context.Context) ([]OutboxItem, error) {
	items, err := s.store.ListOutbox(ctx)
	if err != nil {
		return nil, err
	}
	allowed, err := s.allowedAccountIDs(ctx, "read", "send")
	if err != nil {
		return nil, err
	}
	out := make([]OutboxItem, 0, len(items))
	for _, item := range items {
		if contains(allowed, item.AccountID) {
			out = append(out, item)
		}
	}
	return out, nil
}

func (s *Service) ListOutboxPage(ctx context.Context, cursor string, limit int) (OutboxPage, error) {
	allowed, err := s.allowedAccountIDs(ctx, "read", "send")
	if err != nil {
		return OutboxPage{}, err
	}
	return s.store.ListOutboxPage(ctx, cursor, limit, allowed)
}

func (s *Service) QueueSend(ctx context.Context, req SendRequest) (OutboxItem, error) {
	ctx, cancel, err := s.begin(ctx, true)
	if err != nil {
		return OutboxItem{}, err
	}
	defer cancel()
	d, err := s.store.GetDraft(ctx, req.DraftID)
	if err != nil {
		return OutboxItem{}, err
	}
	if d.Revision != req.Revision {
		return OutboxItem{}, ErrConflict
	}
	ctx, releaseAccount := s.trackAccountOperation(ctx, cancel, d.AccountID)
	defer releaseAccount()
	gate := s.accountGate(d.AccountID)
	gate.RLock()
	defer gate.RUnlock()
	if err := validateDraft(d); err != nil {
		return OutboxItem{}, err
	}
	if len(d.To)+len(d.CC)+len(d.BCC) == 0 {
		return OutboxItem{}, fmt.Errorf("%w: sending requires a recipient", ErrInvalid)
	}
	if err := s.bindAttachments(ctx, &d); err != nil {
		return OutboxItem{}, err
	}
	if err := validateOutgoingSize(d); err != nil {
		return OutboxItem{}, err
	}
	if req.Timezone == "" {
		req.Timezone = "UTC"
	}
	if _, err := time.LoadLocation(req.Timezone); err != nil {
		return OutboxItem{}, fmt.Errorf("%w: invalid schedule timezone", ErrInvalid)
	}
	_, sender, err := s.sendAccount(ctx, d.AccountID)
	if err != nil {
		return OutboxItem{}, err
	}
	if err := ctx.Err(); err != nil {
		return OutboxItem{}, err
	}
	if sender.Protocol != "agentmail" && encodedMessageSize(d) > maxOutgoingMessageBytes {
		return OutboxItem{}, ErrTooLarge
	}
	item, err := s.store.QueueSend(ctx, req, d)
	if err != nil {
		return OutboxItem{}, err
	}
	s.emit(Event{Type: "outbox", AccountID: item.AccountID, ID: item.ID, Status: item.Status})
	return item, nil
}

func (s *Service) CancelSend(ctx context.Context, id string) error {
	ctx, cancel, err := s.begin(ctx, false)
	if err != nil {
		return err
	}
	defer cancel()
	found, _, err := s.authorizedOutboxItem(ctx, id)
	if err != nil {
		return err
	}
	ctx, releaseAccount := s.trackAccountOperation(ctx, cancel, found.AccountID)
	defer releaseAccount()
	gate := s.accountGate(found.AccountID)
	gate.RLock()
	defer gate.RUnlock()
	_, account, err := s.authorizedOutboxItem(ctx, id)
	if err != nil {
		return err
	}
	if account.Disabled {
		return ErrDisabled
	}
	if account.ReadOnly {
		return ErrReadOnly
	}
	if _, _, err := s.sendAccount(ctx, found.AccountID); err != nil {
		return err
	}
	if err := s.store.CancelSend(ctx, id); err != nil {
		return err
	}
	s.emit(Event{Type: "outbox", ID: id, Status: "cancelled"})
	return nil
}

func (s *Service) RetrySend(ctx context.Context, id string) (OutboxItem, error) {
	ctx, cancel, err := s.begin(ctx, true)
	if err != nil {
		return OutboxItem{}, err
	}
	defer cancel()
	found, _, err := s.authorizedOutboxItem(ctx, id)
	if err != nil {
		return OutboxItem{}, err
	}
	ctx, releaseAccount := s.trackAccountOperation(ctx, cancel, found.AccountID)
	defer releaseAccount()
	gate := s.accountGate(found.AccountID)
	gate.RLock()
	defer gate.RUnlock()
	if _, _, err := s.sendAccount(ctx, found.AccountID); err != nil {
		return OutboxItem{}, err
	}
	item, err := s.store.RetrySend(ctx, id)
	if err != nil {
		return OutboxItem{}, err
	}
	s.emit(Event{Type: "outbox", AccountID: item.AccountID, ID: item.ID, Status: item.Status})
	return item, nil
}

func (s *Service) authorizedOutboxItem(ctx context.Context, id string) (OutboxItem, Account, error) {
	item, err := s.store.GetOutbox(ctx, id)
	if err != nil {
		return OutboxItem{}, Account{}, err
	}
	allowed, err := s.allowedAccountIDs(ctx, "read", "send")
	if err != nil {
		return OutboxItem{}, Account{}, err
	}
	if !contains(allowed, item.AccountID) {
		return OutboxItem{}, Account{}, ErrNotFound
	}
	account, err := s.authorizedAccount(ctx, item.AccountID)
	return item, account, err
}

func (s *Service) sendAccount(ctx context.Context, id string) (Adapter, Account, error) {
	adapter, account, err := s.resolve(ctx, id)
	if err != nil {
		return nil, Account{}, err
	}
	if account.Disabled {
		return nil, Account{}, ErrDisabled
	}
	if account.ReadOnly {
		return nil, Account{}, ErrReadOnly
	}
	if !hasCapability(account.Capabilities, "send") {
		return nil, Account{}, ErrCapability
	}
	return adapter, account, nil
}

func (s *Service) outboxLoop(ctx context.Context) {
	defer s.lifeWG.Done()
	slots := make(chan struct{}, 3)
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			select {
			case slots <- struct{}{}:
				s.lifeWG.Go(func() { defer func() { <-slots }(); s.dispatchDue(ctx) })
			default:
			}
		}
	}
}

func (s *Service) dispatchDue(parent context.Context) {
	parent, stop := context.WithTimeout(parent, 2*smtpDataDeadline(maxOutgoingMessageBytes)+time.Minute)
	defer stop()
	p := s.runtimePolicy()
	if !p.Enabled || p.ReadOnly {
		return
	}
	settings, err := s.store.GetSettings(parent)
	if err != nil || !settings.Enabled {
		return
	}
	ctx, cancel, err := s.begin(parent, true)
	if err != nil {
		return
	}
	defer cancel()
	s.outboxMu.Lock()
	item, draft, err := s.store.ClaimDue(ctx, time.Now())
	s.outboxMu.Unlock()
	if err != nil {
		return
	}
	ctx, releaseAccount := s.trackAccountOperation(ctx, cancel, item.AccountID)
	defer releaseAccount()
	gate := s.accountGate(item.AccountID)
	gate.RLock()
	defer gate.RUnlock()
	adapter, account, err := s.sendAccount(ctx, item.AccountID)
	if err != nil {
		status := "failed"
		s.finishSend(ctx, item.ID, status, "account_unavailable", "")
		s.emit(Event{Type: "outbox", AccountID: item.AccountID, ID: item.ID, Status: status})
		return
	}
	if err := validateOutgoingSize(draft); err != nil {
		s.finishSend(ctx, item.ID, "failed", "message_too_large", "")
		s.emit(Event{Type: "outbox", AccountID: item.AccountID, ID: item.ID, Status: "failed"})
		return
	}
	for i := range draft.Attachments {
		if !s.store.BlobOwnedBy(ctx, draft.Attachments[i].ID, "draft", draft.ID) {
			s.finishSend(ctx, item.ID, "failed", "attachment_unavailable", "")
			s.emit(Event{Type: "outbox", AccountID: item.AccountID, ID: item.ID, Status: "failed"})
			return
		}
		_, f, openErr := s.blobs.Open(ctx, draft.Attachments[i].ID)
		if openErr != nil {
			s.finishSend(ctx, item.ID, "failed", "attachment_unavailable", "")
			s.emit(Event{Type: "outbox", AccountID: item.AccountID, ID: item.ID, Status: "failed"})
			return
		}
		data, readErr := io.ReadAll(io.LimitReader(f, s.blobs.maxFile+1))
		closeErr := f.Close()
		if readErr != nil || closeErr != nil || int64(len(data)) > s.blobs.maxFile {
			s.finishSend(ctx, item.ID, "failed", "attachment_unavailable", "")
			s.emit(Event{Type: "outbox", AccountID: item.AccountID, ID: item.ID, Status: "failed"})
			return
		}
		draft.Attachments[i].Data = data
	}
	adapter, account, err = s.sendAccount(ctx, item.AccountID)
	if err != nil {
		s.finishSend(ctx, item.ID, "failed", "account_unavailable", "")
		s.emit(Event{Type: "outbox", AccountID: item.AccountID, ID: item.ID, Status: "failed"})
		return
	}
	if err := ctx.Err(); err != nil {
		s.finishSend(ctx, item.ID, "failed", "account_unavailable", "")
		s.emit(Event{Type: "outbox", AccountID: item.AccountID, ID: item.ID, Status: "failed"})
		return
	}
	result, sendErr := adapter.Send(ctx, Outgoing{Draft: draft})
	if sendErr != nil {
		status := "unknown"
		if result.Rejected {
			status = "failed"
		}
		code := "transport_unknown"
		if status == "failed" {
			code = "provider_rejected"
		}
		s.finishSend(ctx, item.ID, status, code, result.RemoteID)
		s.emit(Event{Type: "outbox", AccountID: item.AccountID, ID: item.ID, Status: status})
		return
	}
	if !result.Confirmed {
		status := "unknown"
		if result.Rejected {
			status = "failed"
		}
		code := "unconfirmed_send"
		if status == "failed" {
			code = "provider_rejected"
		}
		s.finishSend(ctx, item.ID, status, code, result.RemoteID)
		s.emit(Event{Type: "outbox", AccountID: item.AccountID, ID: item.ID, Status: status})
		return
	}
	// The mail was delivered: finishSend logs and retries its own failure, so
	// the Sent copy, local index and outbox event must still follow.
	recorded := s.finishSend(ctx, item.ID, "sent", "", result.RemoteID) == nil
	appendErr := error(nil)
	copied := account.Protocol == "gmail_api"
	accountSettings, _ := s.store.AccountSettings(ctx, account.ID)
	if ctx.Err() != nil {
		appendErr = ctx.Err()
	} else if _, _, err := s.sendAccount(ctx, account.ID); err != nil {
		appendErr = err
	} else if mappedID := accountSettings.FolderMap["sent"]; mappedID != "" {
		if appender, ok := adapter.(MappedSentAppender); ok {
			var mapped Folder
			folders, _ := s.store.Folders(ctx, account.ID)
			for _, folder := range folders {
				if folder.ID == mappedID {
					mapped = folder
					break
				}
			}
			if mapped.ID == "" {
				appendErr = ErrCapability
			} else {
				appendErr = appender.AppendSentTo(ctx, Outgoing{Draft: draft}, result, mapped)
				copied = copied || account.Protocol == "imap"
			}
		} else if appender, ok := adapter.(SentAppender); ok {
			appendErr = appender.AppendSent(ctx, Outgoing{Draft: draft}, result)
			copied = copied || account.Protocol == "imap"
		}
	} else if appender, ok := adapter.(SentAppender); ok {
		appendErr = appender.AppendSent(ctx, Outgoing{Draft: draft}, result)
		copied = copied || account.Protocol == "imap"
	}
	if appendErr != nil {
		_ = s.store.SetSentAppendError(context.WithoutCancel(ctx), item.ID, "sent_copy_failed")
	} else if recorded && copied {
		s.releaseSent(context.WithoutCancel(ctx), draft, item.ID)
	}
	if result.Message != nil {
		m := *result.Message
		if m.AccountID == "" {
			m.AccountID = account.ID
		}
		if m.FolderID == "" {
			if folders, e := adapter.Folders(ctx); e == nil {
				for _, f := range folders {
					if f.Kind == "sent" || f.Kind == "Sent" {
						m.FolderID = f.ID
						break
					}
				}
			}
		}
		if m.RemoteID != "" && m.FolderID != "" {
			_, _ = s.store.PutMessages(context.WithoutCancel(ctx), []Message{m})
		}
	}
	s.emit(Event{Type: "outbox", AccountID: item.AccountID, ID: item.ID, Status: "sent"})
}

func encodedMessageSize(d Draft) int64 {
	size := int64(len(d.Text) + len(d.HTML))
	for _, a := range d.Attachments {
		n := (a.Size + 2) / 3 * 4
		size += n + 2*(n/76)
	}
	return size
}

func validateOutgoingSize(draft Draft) error {
	var total int64
	for _, attachment := range draft.Attachments {
		if attachment.Size < 0 || attachment.Size > maxOutgoingAttachmentBytes-total {
			return fmt.Errorf("%w: outgoing attachments exceed size limit", ErrInvalid)
		}
		total += attachment.Size
	}
	if int64(len(draft.Text))+int64(len(draft.HTML))+total > maxOutgoingMessageBytes {
		return fmt.Errorf("%w: outgoing message exceeds size limit", ErrInvalid)
	}
	return nil
}

func (s *Service) syncLoop(ctx context.Context) {
	defer s.lifeWG.Done()
	ticker := time.NewTicker(10 * time.Second)
	defer ticker.Stop()
	s.syncAll(ctx)
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.syncAll(ctx)
		}
	}
}

func (s *Service) ensureStarted() bool {
	s.lifeMu.Lock()
	defer s.lifeMu.Unlock()
	return s.lifeCancel != nil
}

// finishSend records a send outcome. A transient store failure is retried once;
// if it still fails the row stays in `sending`, which restart reconciliation
// marks unknown. The row is never moved to a replayable state.
func (s *Service) finishSend(ctx context.Context, id, status, message, remoteID string) error {
	ctx = context.WithoutCancel(ctx)
	err := s.store.FinishSend(ctx, id, status, message, remoteID)
	if err == nil || errors.Is(err, ErrConflict) {
		return err
	}
	time.Sleep(100 * time.Millisecond)
	if err = s.store.FinishSend(ctx, id, status, message, remoteID); err != nil {
		slog.Error("mailer: could not record send outcome; row stays in sending until restart marks it unknown", "outbox_id", id, "status", status, "error", err)
	}
	return err
}
