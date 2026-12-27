package mailer

import (
	"context"
	"fmt"
	"log/slog"
)

func (s *Service) bindAttachments(ctx context.Context, d *Draft) error {
	seen := make(map[string]bool, len(d.Attachments))
	for i, a := range d.Attachments {
		if seen[a.ID] || !s.store.BlobOwnedBy(ctx, a.ID, "draft", d.ID) {
			return fmt.Errorf("%w: invalid draft attachment", ErrInvalid)
		}
		seen[a.ID] = true
		stored, _, err := s.store.Blob(ctx, a.ID)
		if err != nil {
			return err
		}
		if a.ContentID != "" {
			if _, err := safeMessageID(a.ContentID); err != nil {
				return ErrInvalid
			}
		}
		stored.ContentID, stored.Inline = a.ContentID, a.Inline
		d.Attachments[i] = stored
	}
	return nil
}

// Only a confirmed remote copy can replace the last local copy. Keep the
// subject, recipients and body for the outbox history and never edit a newer draft.
func (s *Service) releaseSent(ctx context.Context, d Draft, job string) {
	if len(d.Attachments) == 0 {
		return
	}
	s.draftMu.Lock()
	defer s.draftMu.Unlock()
	d.Attachments = nil
	body, err := marshal(d)
	if err != nil {
		return
	}
	tx, err := s.store.db.BeginTx(ctx, nil)
	if err != nil {
		return
	}
	defer tx.Rollback()
	result, err := tx.ExecContext(ctx, "UPDATE mailer_drafts SET body=? WHERE id=? AND revision=? AND EXISTS (SELECT 1 FROM mailer_outbox WHERE id=? AND draft_id=? AND revision=? AND status='sent' AND append_error='')", body, d.ID, d.Revision, job, d.ID, d.Revision)
	if err != nil {
		return
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return
	}
	if _, err = tx.ExecContext(ctx, "DELETE FROM mailer_outbox_blobs WHERE outbox_id=?", job); err != nil {
		return
	}
	if err = tx.Commit(); err != nil {
		return
	}
	s.blobs.reclaim(ctx, d.ID)
}

// Called at startup or under draftMu, outside the upload-to-revision interval.
func (b *BlobStore) reclaim(ctx context.Context, draft string) {
	b.mu.Lock()
	defer b.mu.Unlock()
	rows, err := b.store.db.QueryContext(ctx, `DELETE FROM mailer_blobs WHERE owner_kind='draft' AND (?='' OR owner_id=?)
 AND NOT EXISTS (SELECT 1 FROM mailer_drafts d,json_each(CAST(d.body AS TEXT),'$.attachments') a
 WHERE d.id=mailer_blobs.owner_id AND json_extract(a.value,'$.id')=mailer_blobs.id)
 AND NOT EXISTS (SELECT 1 FROM mailer_outbox_blobs b JOIN mailer_outbox o ON o.id=b.outbox_id
 WHERE b.blob_id=mailer_blobs.id AND o.status!='cancelled') RETURNING id`, draft, draft)
	if err != nil {
		slog.Warn("Cannot reconcile mail attachments", "error", err)
		return
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return
		}
		ids = append(ids, id)
	}
	if rows.Err() != nil || rows.Close() != nil {
		return
	}
	for _, id := range ids {
		if validBlobID(id) {
			if err := b.removeFile(id); err != nil {
				slog.Warn("Cannot remove retired mail attachment", "error", err)
			}
		}
	}
}
