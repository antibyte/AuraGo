package mailer

import (
	"context"
	"fmt"
	"strings"
	"time"
)

// Message facts hold what the attachment and recipient filters would otherwise
// parse out of every stored body. Triggers keep them in step with each write and
// delete, also those of an older program version; FillMessageFacts derives them
// for mail stored before the table existed.

const (
	// factsSeparator joins recipients, so a search never spans two addresses.
	factsSeparator = "\x1f"
	factsBatchSize = 100
	factsPause     = 25 * time.Millisecond
)

// filesFrom is true when a JSON document lists more attachments than embedded
// pictures; an entry that is no object counts as a file, because an error here
// would keep the mail from being stored. recipientsFrom joins to and cc.
func filesFrom(doc, count, list string) string {
	return fmt.Sprintf(`max(coalesce(json_extract(%[1]s,'%[2]s'),0),coalesce(json_array_length(%[1]s,'%[3]s'),0))
>(SELECT count(*) FROM json_each(%[1]s,'%[3]s') a WHERE CASE WHEN a.type='object' THEN json_extract(a.value,'$.inline')=1 ELSE 0 END)`, doc, count, list)
}

func recipientsFrom(doc, to, cc string) string {
	return fmt.Sprintf(`coalesce((SELECT group_concat(value,char(31)) FROM json_each(%[1]s,'%[2]s')),'')||char(31)||
coalesce((SELECT group_concat(value,char(31)) FROM json_each(%[1]s,'%[3]s')),'')`, doc, to, cc)
}

// factsDoc cuts the few fields the facts need out of a body, so the large body
// is parsed only once. A damaged body yields no fields: no files, no recipient.
func factsDoc(body string) string {
	return strings.ReplaceAll(`CASE WHEN json_valid(CAST(BODY AS TEXT)) THEN json_extract(CAST(BODY AS TEXT),'$.attachment_count','$.attachments','$.to','$.cc') ELSE '[null,null,null,null]' END`, "BODY", body)
}

// factsFromDoc are the two facts columns of a factsDoc.
func factsFromDoc(doc string) (files, recipients string) {
	return filesFrom(doc, "$[0]", "$[1]"), recipientsFrom(doc, "$[2]", "$[3]")
}

// factsSchema is additive: an older program ignores the table and its own
// writes still fire the triggers. They park the factsDoc in recipients and then
// derive both columns from it.
func factsSchema() string {
	files, recipients := factsFromDoc("recipients")
	write := `BEGIN
DELETE FROM mailer_message_facts WHERE message_id=NEW.id;
INSERT INTO mailer_message_facts(message_id,has_files,recipients) VALUES(NEW.id,0,` + factsDoc("NEW.body") + `);
UPDATE mailer_message_facts SET has_files=` + files + `,recipients=` + recipients + ` WHERE message_id=NEW.id;
END;`
	return `CREATE TABLE IF NOT EXISTS mailer_message_facts (message_id TEXT PRIMARY KEY, has_files INTEGER NOT NULL, recipients TEXT NOT NULL) WITHOUT ROWID;
CREATE TRIGGER IF NOT EXISTS mailer_message_facts_insert AFTER INSERT ON mailer_messages ` + write + `
CREATE TRIGGER IF NOT EXISTS mailer_message_facts_update AFTER UPDATE OF body ON mailer_messages ` + write + `
CREATE TRIGGER IF NOT EXISTS mailer_message_facts_delete AFTER DELETE ON mailer_messages BEGIN
DELETE FROM mailer_message_facts WHERE message_id=OLD.id;
END;`
}

// storedFiles answers the attachment filter from the body. The byte search
// spares mail without any attachment key the JSON parsing.
func storedFiles(body string) string {
	text := "CAST(" + body + " AS TEXT)"
	return "CASE WHEN instr(" + body + ",CAST('\"attach' AS BLOB))=0 THEN 0 WHEN NOT json_valid(" + text + ") THEN 0 ELSE " +
		filesFrom(text, "$.attachment_count", "$.attachments") + " END"
}

// attachmentFilter selects messages with files. Until every message has facts
// the stored body answers for the others.
func attachmentFilter(complete bool) string {
	if complete {
		return "m.id IN (SELECT message_id FROM mailer_message_facts WHERE has_files=1)"
	}
	return "coalesce((SELECT has_files FROM mailer_message_facts f WHERE f.message_id=m.id)," + storedFiles("m.body") + ")"
}

// recipientFilter selects messages with a matching to or cc address.
func recipientFilter(recipient string, complete bool) (string, []any) {
	pattern := "%" + escapeLike(recipient) + "%"
	stored := `CASE WHEN json_valid(CAST(m.body AS TEXT)) THEN EXISTS (SELECT 1 FROM json_each(CAST(m.body AS TEXT),'$.to') WHERE value LIKE ? ESCAPE '\')
OR EXISTS (SELECT 1 FROM json_each(CAST(m.body AS TEXT),'$.cc') WHERE value LIKE ? ESCAPE '\') ELSE 0 END`
	switch {
	case strings.Contains(recipient, factsSeparator):
		return stored, []any{pattern, pattern}
	case complete:
		return `m.id IN (SELECT message_id FROM mailer_message_facts WHERE recipients LIKE ? ESCAPE '\')`, []any{pattern}
	}
	return `coalesce((SELECT f.recipients LIKE ? ESCAPE '\' FROM mailer_message_facts f WHERE f.message_id=m.id),` + stored + `)`, []any{pattern, pattern, pattern}
}

// FillMessageFacts derives the missing facts in small batches and returns when
// none are left or ctx ends. A later call continues where this one stopped; a
// call while another one runs returns at once.
func (s *Store) FillMessageFacts(ctx context.Context) error {
	if !s.factsMu.TryLock() {
		return nil
	}
	defer s.factsMu.Unlock()
	after := int64(0)
	for !s.factsComplete.Load() {
		found, last, err := s.fillFactsBatch(ctx, after, factsBatchSize)
		if err != nil {
			return err
		}
		if found == 0 {
			s.factsComplete.Store(true)
			break
		}
		after = last
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(factsPause):
		}
	}
	return nil
}

// fillFactsBatch reads and parses the bodies without a write lock and then
// stores the results in one short transaction.
func (s *Store) fillFactsBatch(ctx context.Context, after int64, limit int) (int, int64, error) {
	docs, last, err := s.readFactsDocs(ctx, after, limit)
	if err != nil || len(docs) == 0 {
		return 0, after, err
	}
	if err := s.storeFacts(ctx, docs); err != nil {
		return 0, after, err
	}
	return len(docs), last, nil
}

type messageDoc struct{ id, doc string }

// readFactsDocs returns the next messages without facts after a row id.
func (s *Store) readFactsDocs(ctx context.Context, after int64, limit int) ([]messageDoc, int64, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT m.rowid,m.id,`+factsDoc("m.body")+` FROM mailer_messages m
WHERE m.rowid>? AND NOT EXISTS (SELECT 1 FROM mailer_message_facts f WHERE f.message_id=m.id) ORDER BY m.rowid LIMIT ?`, after, limit)
	if err != nil {
		return nil, after, fmt.Errorf("read mail without facts: %w", err)
	}
	defer rows.Close()
	docs := make([]messageDoc, 0, limit)
	for rows.Next() {
		var d messageDoc
		if err := rows.Scan(&after, &d.id, &d.doc); err != nil {
			return nil, after, fmt.Errorf("read mail facts: %w", err)
		}
		docs = append(docs, d)
	}
	if err := rows.Err(); err != nil {
		return nil, after, fmt.Errorf("read mail without facts: %w", err)
	}
	return docs, after, nil
}

// storeFacts writes one batch. A message written since it was read already has
// newer facts from its trigger; a deleted one gets none.
func (s *Store) storeFacts(ctx context.Context, docs []messageDoc) error {
	files, recipients := factsFromDoc("?2")
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin mail facts batch: %w", err)
	}
	defer tx.Rollback()
	insert, err := tx.PrepareContext(ctx, `INSERT OR IGNORE INTO mailer_message_facts(message_id,has_files,recipients)
SELECT ?1,`+files+`,`+recipients+` WHERE EXISTS (SELECT 1 FROM mailer_messages WHERE id=?1)`)
	if err != nil {
		return fmt.Errorf("prepare mail facts: %w", err)
	}
	defer insert.Close()
	for _, d := range docs {
		if _, err := insert.ExecContext(ctx, d.id, d.doc); err != nil {
			return fmt.Errorf("store mail facts: %w", err)
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit mail facts batch: %w", err)
	}
	return nil
}
