package mailer

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
)

func (s *Service) GetMessage(ctx context.Context, id string) (Message, error) {
	m, err := s.store.GetMessage(ctx, id)
	if err != nil {
		return Message{}, err
	}
	messages := []Message{m}
	if err := s.readMessages(ctx, messages, false); err != nil {
		return Message{}, err
	}
	return messages[0], nil
}

func (s *Service) readMessages(ctx context.Context, messages []Message, partial bool) error {
	if len(messages) == 0 {
		return ErrNotFound
	}
	id := messages[0].AccountID
	for _, m := range messages {
		if m.AccountID != id {
			return ErrCapability
		}
	}
	if err := s.readable(ctx, id); err != nil {
		return err
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	ctx, release := s.trackAccountOperation(ctx, cancel, id)
	defer release()
	var adapter Adapter
	for i, m := range messages {
		if m.ReadError != "" || m.Text != "" || m.HTML != "" || len(m.Raw) > 0 {
			continue
		}
		if adapter == nil {
			settings, err := s.store.GetSettings(ctx)
			if err != nil {
				return err
			}
			if !settings.Enabled {
				break
			}
			current, a, err := s.resolve(ctx, id)
			if err != nil {
				return err
			}
			if a.Disabled {
				return ErrDisabled
			}
			if !hasCapability(a.Capabilities, "read") {
				return ErrCapability
			}
			adapter = current
		}
		hydrated, err := adapter.Read(ctx, m.FolderID, m.RemoteID)
		if err != nil {
			if !partial || errors.Is(err, ErrDisabled) || errors.Is(err, ErrCapability) || errors.Is(err, ErrReadOnly) || errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
				return err
			}
			messages[i].ReadError = "message_unavailable"
			continue
		}
		mergeHydratedMessage(&hydrated, m)
		gate := s.accountGate(id)
		gate.RLock()
		err = s.readable(ctx, id)
		if err == nil {
			messages[i], err = s.store.MergeMessageContent(ctx, hydrated, s.opts.MaxMessageCacheBytes)
		}
		gate.RUnlock()
		if err != nil && !errors.Is(err, ErrStorageFull) {
			return err
		}
	}
	if adapter != nil {
		return s.readable(ctx, id)
	}
	return ctx.Err()
}

func mergeHydratedMessage(hydrated *Message, indexed Message) {
	hydrated.ID = indexed.ID
	hydrated.AccountID = indexed.AccountID
	hydrated.FolderID = indexed.FolderID
	hydrated.RemoteID = indexed.RemoteID
	hydrated.ThreadID = indexed.ThreadID
	if hydrated.Date.IsZero() {
		hydrated.Date = indexed.Date
	}
	if hydrated.Subject == "" {
		hydrated.Subject = indexed.Subject
	}
	if hydrated.From == "" {
		hydrated.From = indexed.From
	}
	if hydrated.ReplyTo == nil {
		hydrated.ReplyTo = indexed.ReplyTo
	}
	if hydrated.To == nil {
		hydrated.To = indexed.To
	}
	if hydrated.CC == nil {
		hydrated.CC = indexed.CC
	}
	if hydrated.BCC == nil {
		hydrated.BCC = indexed.BCC
	}
	if hydrated.MessageID == "" {
		hydrated.MessageID = indexed.MessageID
	}
	if hydrated.InReplyTo == "" {
		hydrated.InReplyTo = indexed.InReplyTo
	}
	if hydrated.References == nil {
		hydrated.References = indexed.References
	}
	if hydrated.Attachments == nil {
		hydrated.Attachments = indexed.Attachments
	}
	if len(hydrated.Raw) == 0 {
		hydrated.Raw = indexed.Raw
	}
	if hydrated.Snippet == "" {
		hydrated.Snippet = indexed.Snippet
	}
	if hydrated.AttachmentCount == 0 {
		hydrated.AttachmentCount = max(indexed.AttachmentCount, len(hydrated.Attachments))
	}
	hydrated.Unread = indexed.Unread
	hydrated.Starred = indexed.Starred
	hydrated.Labels = indexed.Labels
	hydrated.SnoozedUntil = indexed.SnoozedUntil
}

func (s *Service) GetThread(ctx context.Context, id string) (Thread, error) {
	messages, err := s.store.GetThread(ctx, id)
	if err != nil {
		return Thread{}, err
	}
	if err := s.readMessages(ctx, messages, true); err != nil {
		return Thread{}, err
	}
	return buildThread(messages), nil
}

// ThreadActions selects only the local state needed to target a conversation.
func (s *Service) ThreadActions(ctx context.Context, id string, kind MutationKind) ([]Message, error) {
	if !validMutation(kind) && kind != "snooze" && kind != "unsnooze" {
		return nil, ErrInvalid
	}
	rows, err := s.store.db.QueryContext(ctx, "SELECT id,account_id,folder_id,unread,starred FROM mailer_messages WHERE thread_id=? ORDER BY date,id", id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var messages []Message
	for rows.Next() {
		var m Message
		if err := rows.Scan(&m.ID, &m.AccountID, &m.FolderID, &m.Unread, &m.Starred); err != nil {
			return nil, err
		}
		if len(messages) > 0 && m.AccountID != messages[0].AccountID {
			return nil, ErrCapability
		}
		messages = append(messages, m)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(messages) == 0 {
		return nil, ErrNotFound
	}
	if err := s.readable(ctx, messages[0].AccountID); err != nil {
		return nil, err
	}
	return messages, nil
}

func (s *Service) RawMessage(ctx context.Context, id string) ([]byte, error) {
	m, err := s.store.GetMessage(ctx, id)
	if err != nil {
		return nil, err
	}
	adapter, account, err := s.resolve(ctx, m.AccountID)
	if err != nil {
		return nil, err
	}
	if account.Disabled {
		return nil, ErrDisabled
	}
	if !hasCapability(account.Capabilities, "read") {
		return nil, ErrCapability
	}
	limit := s.blobs.maxFile * 2
	if len(m.Raw) > 0 {
		if int64(len(m.Raw)) > limit {
			return nil, errors.New("raw message exceeds configured size limit")
		}
		return append([]byte(nil), m.Raw...), nil
	}
	if !s.runtimePolicy().Enabled {
		return nil, ErrDisabled
	}
	settings, err := s.store.GetSettings(ctx)
	if err != nil {
		return nil, err
	}
	if !settings.Enabled {
		return nil, ErrDisabled
	}
	raw, err := adapter.Raw(ctx, m.FolderID, m.RemoteID)
	if err != nil {
		return nil, err
	}
	if int64(len(raw)) > limit {
		return nil, errors.New("raw message exceeds configured size limit")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	content := Message{ID: m.ID, Raw: append([]byte(nil), raw...)}
	if _, err := s.store.MergeMessageContent(ctx, content, s.opts.MaxMessageCacheBytes); err != nil && !errors.Is(err, ErrStorageFull) {
		return nil, err
	}
	return raw, nil
}

func (s *Service) MessageAttachment(ctx context.Context, messageID, attachmentID string) (Attachment, io.ReadCloser, error) {
	m, err := s.store.GetMessage(ctx, messageID)
	if err != nil {
		return Attachment{}, nil, err
	}
	adapter, account, err := s.resolve(ctx, m.AccountID)
	if err != nil {
		return Attachment{}, nil, err
	}
	if account.Disabled {
		return Attachment{}, nil, ErrDisabled
	}
	if !hasCapability(account.Capabilities, "read") {
		return Attachment{}, nil, ErrCapability
	}
	meta, ok := attachmentMetadata(m.Attachments, attachmentID)
	if !ok {
		return Attachment{}, nil, ErrNotFound
	}
	if len(m.Raw) > 0 {
		_, _, _, _, _, _, attachments, _, err := ParseMIME(m.Raw, int64(len(m.Raw)))
		if err != nil {
			return Attachment{}, nil, err
		}
		for _, attachment := range attachments {
			if attachment.ID == attachmentID {
				return attachment, io.NopCloser(bytes.NewReader(attachment.Data)), nil
			}
		}
		return Attachment{}, nil, ErrNotFound
	}
	if !s.runtimePolicy().Enabled {
		return Attachment{}, nil, ErrDisabled
	}
	settings, err := s.store.GetSettings(ctx)
	if err != nil {
		return Attachment{}, nil, err
	}
	if !settings.Enabled {
		return Attachment{}, nil, ErrDisabled
	}
	reader, err := adapter.Attachment(ctx, m.FolderID, m.RemoteID, attachmentID)
	if err != nil {
		return Attachment{}, nil, err
	}
	data, readErr := io.ReadAll(io.LimitReader(reader, s.blobs.maxFile+1))
	closeErr := reader.Close()
	if readErr != nil {
		return Attachment{}, nil, readErr
	}
	if closeErr != nil {
		return Attachment{}, nil, closeErr
	}
	if int64(len(data)) > s.blobs.maxFile {
		return Attachment{}, nil, fmt.Errorf("mail attachment exceeds configured size limit")
	}
	meta.Size = int64(len(data))
	return meta, io.NopCloser(bytes.NewReader(data)), nil
}

func attachmentMetadata(attachments []Attachment, id string) (Attachment, bool) {
	for _, attachment := range attachments {
		if attachment.ID == id {
			return attachment, true
		}
	}
	return Attachment{}, false
}
