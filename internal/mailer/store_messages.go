package mailer

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"
)

const (
	defaultMailCacheBytes = int64(2 << 30)
	maxRawSyncPageBytes   = int64(64 << 20)
)

func messageID(accountID, folderID, remoteID string) string {
	sum := sha256.Sum256([]byte(accountID + "\x00" + folderID + "\x00" + remoteID))
	return hex.EncodeToString(sum[:16])
}

// PutMessages upserts the provider metadata and returns only records that were
// new to the local index, which is the set eligible for automatic rules.
func (s *Store) PutMessages(ctx context.Context, messages []Message) ([]Message, error) {
	return s.PutMessagesWithLimit(ctx, messages, defaultMailCacheBytes)
}

func (s *Store) PutMessagesWithLimit(ctx context.Context, messages []Message, maxRawBytes int64) ([]Message, error) {
	return s.putMessagesWithLimits(ctx, messages, maxRawBytes, maxRawSyncPageBytes)
}

func (s *Store) PutSyncMessagesWithLimit(ctx context.Context, messages []Message, maxRawBytes int64) ([]Message, error) {
	return s.putSyncMessagesWithLimits(ctx, messages, maxRawBytes, maxRawSyncPageBytes)
}

func (s *Store) putMessagesWithLimits(ctx context.Context, messages []Message, maxRawBytes, maxPageBytes int64) ([]Message, error) {
	return s.putMessages(ctx, messages, maxRawBytes, maxPageBytes, false)
}

func (s *Store) putSyncMessagesWithLimits(ctx context.Context, messages []Message, maxRawBytes, maxPageBytes int64) ([]Message, error) {
	return s.putMessages(ctx, messages, maxRawBytes, maxPageBytes, true)
}

func (s *Store) putMessages(ctx context.Context, messages []Message, maxRawBytes, maxPageBytes int64, queueRules bool) ([]Message, error) {
	if maxRawBytes <= 0 {
		maxRawBytes = defaultMailCacheBytes
	}
	if maxPageBytes <= 0 {
		maxPageBytes = maxRawSyncPageBytes
	}
	var pageBytes int64
	for _, message := range messages {
		pageBytes += int64(len(message.Raw))
		if pageBytes > maxPageBytes {
			return nil, ErrStorageFull
		}
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("begin message sync: %w", err)
	}
	defer tx.Rollback()
	var usedCacheBytes int64
	if err := tx.QueryRowContext(ctx, "SELECT COALESCE(SUM(length(raw)+length(body)),0) FROM mailer_messages").Scan(&usedCacheBytes); err != nil {
		return nil, fmt.Errorf("check mail cache quota: %w", err)
	}
	created := make([]Message, 0)
	for _, m := range messages {
		if m.AccountID == "" || m.FolderID == "" || m.RemoteID == "" {
			return nil, errors.New("synced mail message is missing its account, folder, or remote ID")
		}
		if m.ID == "" {
			m.ID = messageID(m.AccountID, m.FolderID, m.RemoteID)
		}
		sanitizeMessageHeaders(&m)
		if m.Date.IsZero() {
			m.Date = time.Now().UTC()
		}
		protocol := ""
		_ = tx.QueryRowContext(ctx, "SELECT protocol FROM mailer_accounts WHERE id=?", m.AccountID).Scan(&protocol)
		m.ThreadID = resolveThreadID(ctx, tx, m, protocol)
		var oldRaw, oldRFC822 []byte
		err := tx.QueryRowContext(ctx, "SELECT body,raw FROM mailer_messages WHERE account_id=? AND folder_id=? AND remote_id=?", m.AccountID, m.FolderID, m.RemoteID).Scan(&oldRaw, &oldRFC822)
		// POP3 has one remote mailbox and the local folder is a client-side
		// organization. Re-indexing an archived message must not move it back.
		if errors.Is(err, sql.ErrNoRows) && strings.EqualFold(protocol, "pop3") {
			err = tx.QueryRowContext(ctx, "SELECT id,folder_id,body,raw FROM mailer_messages WHERE account_id=? AND remote_id=? LIMIT 1", m.AccountID, m.RemoteID).Scan(&m.ID, &m.FolderID, &oldRaw, &oldRFC822)
		}
		isNew := errors.Is(err, sql.ErrNoRows)
		if err == nil {
			var old Message
			if err := unmarshal(oldRaw, &old); err != nil {
				return nil, err
			}
			m.ID = old.ID
			if m.Text == "" {
				m.Text = old.Text
			}
			if m.HTML == "" {
				m.HTML = old.HTML
			}
			if m.Attachments == nil {
				m.Attachments = old.Attachments
			}
			if m.Labels == nil {
				m.Labels = old.Labels
			}
			if strings.EqualFold(protocol, "pop3") {
				// POP3 has no server-side read or star state; these flags belong
				// to the local cache and must survive every mailbox refresh.
				m.Unread = old.Unread
				m.Starred = old.Starred
			}
			if old.SnoozedUntil.After(m.SnoozedUntil) {
				m.SnoozedUntil = old.SnoozedUntil
			}
			if len(m.Raw) == 0 {
				m.Raw = oldRFC822
			}
		} else if !errors.Is(err, sql.ErrNoRows) {
			return nil, fmt.Errorf("read indexed message: %w", err)
		}
		labels, err := marshal(m.Labels)
		if err != nil {
			return nil, err
		}
		body, err := marshal(m)
		if err != nil {
			return nil, err
		}
		pageBytes += int64(len(body))
		if pageBytes > maxPageBytes {
			return nil, ErrStorageFull
		}
		delta := int64(len(m.Raw) + len(body) - len(oldRFC822) - len(oldRaw))
		if delta > 0 && usedCacheBytes+delta > maxRawBytes {
			return nil, ErrStorageFull
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO mailer_messages(id,account_id,folder_id,remote_id,thread_id,message_id,in_reply_to,subject,sender,date,unread,starred,labels,snoozed_until,body,raw)
VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(account_id,folder_id,remote_id) DO UPDATE SET thread_id=excluded.thread_id,message_id=excluded.message_id,in_reply_to=excluded.in_reply_to,subject=excluded.subject,sender=excluded.sender,date=excluded.date,unread=excluded.unread,starred=excluded.starred,labels=excluded.labels,snoozed_until=CASE WHEN mailer_messages.snoozed_until>excluded.snoozed_until THEN mailer_messages.snoozed_until ELSE excluded.snoozed_until END,body=excluded.body,raw=CASE WHEN length(excluded.raw)>0 THEN excluded.raw ELSE mailer_messages.raw END`,
			m.ID, m.AccountID, m.FolderID, m.RemoteID, m.ThreadID, normalizeMessageID(m.MessageID), normalizeMessageID(m.InReplyTo), m.Subject, m.From, timeNS(m.Date), m.Unread, m.Starred, labels, timeNS(m.SnoozedUntil), body, nullIfEmpty(m.Raw))
		if err != nil {
			return nil, fmt.Errorf("index mail message: %w", err)
		}
		usedCacheBytes += delta
		if err := replaceMessageReferences(ctx, tx, m); err != nil {
			return nil, err
		}
		if isNew && strings.EqualFold(protocol, "imap") {
			// Possible copies of an unconfirmed MOVE must not run arrival rules.
			var moved bool
			if err := tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM mailer_messages WHERE account_id=? AND folder_id=? AND remote_id GLOB 'pending:*' AND message_id=? AND subject=? AND sender=?)", m.AccountID, m.FolderID, normalizeMessageID(m.MessageID), m.Subject, m.From).Scan(&moved); err != nil {
				return nil, err
			}
			if moved {
				isNew = false
			}
		}
		if isNew {
			created = append(created, m)
		}
		if isNew && m.MessageID != "" {
			if childThread, err := referencedChildThread(ctx, tx, m.AccountID, normalizeMessageID(m.MessageID)); err == nil && childThread != "" && childThread != m.ThreadID {
				m.ThreadID = childThread
				updated, _ := marshal(m)
				_, _ = tx.ExecContext(ctx, "UPDATE mailer_messages SET thread_id=?,body=? WHERE id=?", childThread, updated, m.ID)
				_, _ = tx.ExecContext(ctx, "UPDATE mailer_messages SET thread_id=? WHERE account_id=? AND id IN (SELECT message_id FROM mailer_message_refs WHERE account_id=? AND referenced_id=?)", childThread, m.AccountID, m.AccountID, normalizeMessageID(m.MessageID))
				if len(created) > 0 && created[len(created)-1].ID == m.ID {
					created[len(created)-1].ThreadID = childThread
				}
			}
		}
	}
	if queueRules {
		if err := queueAutomaticRuleRuns(ctx, tx, created); err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit message sync: %w", err)
	}
	return created, nil
}

func queueAutomaticRuleRuns(ctx context.Context, tx *sql.Tx, messages []Message) error {
	rulesByAccount := make(map[string][]Rule)
	loaded := make(map[string]bool)
	for _, message := range messages {
		if !loaded[message.AccountID] {
			rows, err := tx.QueryContext(ctx, "SELECT body FROM mailer_rules WHERE enabled=1 AND (account_id='' OR account_id=?) ORDER BY created_at,id", message.AccountID)
			if err != nil {
				return fmt.Errorf("load rules for new mail: %w", err)
			}
			for rows.Next() {
				var body []byte
				var rule Rule
				if err := rows.Scan(&body); err != nil {
					rows.Close()
					return err
				}
				if err := unmarshal(body, &rule); err != nil {
					rows.Close()
					return err
				}
				rulesByAccount[message.AccountID] = append(rulesByAccount[message.AccountID], rule)
			}
			if err := rows.Err(); err != nil {
				rows.Close()
				return err
			}
			if err := rows.Close(); err != nil {
				return err
			}
			loaded[message.AccountID] = true
		}
		for _, rule := range rulesByAccount[message.AccountID] {
			body, err := marshal(rule)
			if err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO mailer_rule_runs(message_id,account_id,rule_id,rule_revision,rule_body,status,updated_at)
VALUES(?,?,?,?,?,'pending',?)`, message.ID, message.AccountID, rule.ID, rule.Revision, body, timeNS(time.Now())); err != nil {
				return fmt.Errorf("queue automatic mail rule: %w", err)
			}
		}
	}
	return nil
}

func backfillMessageHeaders(ctx context.Context, tx *sql.Tx) error {
	rows, err := tx.QueryContext(ctx, "SELECT account_id,id,body FROM mailer_messages")
	if err != nil {
		return err
	}
	type entry struct {
		accountID string
		id        string
		message   Message
	}
	entries := make([]entry, 0)
	for rows.Next() {
		var item entry
		var body []byte
		if err := rows.Scan(&item.accountID, &item.id, &body); err != nil {
			rows.Close()
			return err
		}
		if err := unmarshal(body, &item.message); err != nil {
			rows.Close()
			return err
		}
		entries = append(entries, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	if err := rows.Close(); err != nil {
		return err
	}
	for _, item := range entries {
		if _, err := tx.ExecContext(ctx, "UPDATE mailer_messages SET message_id=?,in_reply_to=? WHERE id=?", normalizeMessageID(item.message.MessageID), normalizeMessageID(item.message.InReplyTo), item.id); err != nil {
			return err
		}
		item.message.AccountID = item.accountID
		item.message.ID = item.id
		if err := replaceMessageReferences(ctx, tx, item.message); err != nil {
			return err
		}
	}
	return nil
}

func normalizeMessageID(value string) string {
	value = strings.TrimSpace(value)
	value = strings.Trim(value, "<>")
	return strings.ToLower(strings.TrimSpace(value))
}

func sanitizeMessageHeaders(message *Message) {
	message.MessageID = cleanMessageID(message.MessageID)
	message.InReplyTo = cleanMessageID(message.InReplyTo)
	refs := make([]string, 0, min(100, len(message.References)))
	for _, raw := range message.References {
		if len(refs) == 100 {
			break
		}
		if value := cleanMessageID(raw); value != "" {
			refs = append(refs, value)
		}
	}
	message.References = refs
}

func cleanMessageID(value string) string {
	value = normalizeMessageID(value)
	if len(value) == 0 || len(value) > 998 || strings.ContainsAny(value, " \t\r\n\x00<>") {
		return ""
	}
	return value
}

func resolveThreadID(ctx context.Context, tx *sql.Tx, message Message, protocol string) string {
	accountID := message.AccountID
	if strings.EqualFold(protocol, "imap") || strings.EqualFold(protocol, "pop3") || strings.EqualFold(protocol, "agentmail") {
		root := ""
		for _, ref := range message.References {
			if id := normalizeMessageID(ref); id != "" {
				root = id
				break
			}
		}
		if root == "" {
			root = normalizeMessageID(message.InReplyTo)
		}
		if root != "" {
			var threadID string
			err := tx.QueryRowContext(ctx, "SELECT thread_id FROM mailer_messages WHERE account_id=? AND message_id=? ORDER BY date,id LIMIT 1", accountID, root).Scan(&threadID)
			if err == nil && threadID != "" {
				return qualifyThreadID(accountID, threadID)
			}
			if messageID := normalizeMessageID(message.MessageID); messageID != "" {
				if childThread, childErr := referencedChildThread(ctx, tx, accountID, messageID); childErr == nil && childThread != "" {
					return qualifyThreadID(accountID, childThread)
				}
			}
			key := sha256.Sum256([]byte(accountID + "\x00" + root))
			return accountID + ":rfc:" + hex.EncodeToString(key[:12])
		}
	}
	if message.ThreadID == "" {
		return qualifyThreadID(accountID, messageID(accountID, message.FolderID, message.RemoteID))
	}
	return qualifyThreadID(accountID, message.ThreadID)
}

func qualifyThreadID(accountID, threadID string) string {
	if threadID == "" {
		return accountID + ":unknown"
	}
	if strings.HasPrefix(threadID, accountID+":") {
		return threadID
	}
	return accountID + ":" + threadID
}

func referencedChildThread(ctx context.Context, tx *sql.Tx, accountID, messageID string) (string, error) {
	var threadID string
	err := tx.QueryRowContext(ctx, `SELECT m.thread_id FROM mailer_message_refs r
JOIN mailer_messages m ON m.account_id=r.account_id AND m.id=r.message_id
WHERE r.account_id=? AND r.referenced_id=? ORDER BY m.date,m.id LIMIT 1`, accountID, messageID).Scan(&threadID)
	return threadID, err
}

func replaceMessageReferences(ctx context.Context, tx *sql.Tx, message Message) error {
	if _, err := tx.ExecContext(ctx, "DELETE FROM mailer_message_refs WHERE account_id=? AND message_id=?", message.AccountID, message.ID); err != nil {
		return err
	}
	seen := make(map[string]struct{}, len(message.References)+1)
	values := append(append([]string(nil), message.References...), message.InReplyTo)
	for _, raw := range values {
		ref := cleanMessageID(raw)
		if ref == "" || ref == normalizeMessageID(message.MessageID) {
			continue
		}
		if _, ok := seen[ref]; ok {
			continue
		}
		seen[ref] = struct{}{}
		if _, err := tx.ExecContext(ctx, "INSERT OR IGNORE INTO mailer_message_refs(account_id,referenced_id,message_id) VALUES(?,?,?)", message.AccountID, ref, message.ID); err != nil {
			return fmt.Errorf("index mail references: %w", err)
		}
	}
	return nil
}

func (s *Store) GetMessage(ctx context.Context, id string) (Message, error) {
	return scanStoredMessage(s.db.QueryRowContext(ctx, "SELECT body,raw,thread_id FROM mailer_messages WHERE id=?", id))
}

func scanStoredMessage(row *sql.Row) (Message, error) {
	var body, raw []byte
	var threadID string
	err := row.Scan(&body, &raw, &threadID)
	if errors.Is(err, sql.ErrNoRows) {
		return Message{}, ErrNotFound
	}
	if err != nil {
		return Message{}, fmt.Errorf("read mail message: %w", err)
	}
	var m Message
	if err := unmarshal(body, &m); err != nil {
		return Message{}, err
	}
	m.Raw = raw
	m.ThreadID = threadID
	return m, nil
}

func (s *Store) GetThread(ctx context.Context, threadID string) ([]Message, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT body,thread_id FROM mailer_messages WHERE thread_id=? ORDER BY date,id", threadID)
	if err != nil {
		return nil, fmt.Errorf("read mail thread: %w", err)
	}
	defer rows.Close()
	messages := make([]Message, 0)
	for rows.Next() {
		var b []byte
		var m Message
		var storedThreadID string
		if err := rows.Scan(&b, &storedThreadID); err != nil {
			return nil, err
		}
		if err := unmarshal(b, &m); err != nil {
			return nil, err
		}
		m.ThreadID = storedThreadID
		messages = append(messages, m)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(messages) == 0 {
		return nil, ErrNotFound
	}
	return messages, nil
}

func (s *Store) QueryMessages(ctx context.Context, q MessageQuery) (MessagePage, error) {
	if q.Limit <= 0 || q.Limit > 200 {
		q.Limit = 50
	}
	if q.Offset < 0 {
		q.Offset = 0
	}
	where, args := messageWhere(q, s.factsComplete.Load())
	var cursor messagePageCursor
	if q.Cursor != "" {
		if err := decodePageCursor(q.Cursor, &cursor); err != nil || cursor.ID == "" || cursor.OldestFirst != q.OldestFirst {
			return MessagePage{}, fmt.Errorf("%w: invalid message cursor", ErrInvalid)
		}
	}
	var total int
	join := " FROM mailer_messages m LEFT JOIN mailer_folders f ON f.account_id=m.account_id AND f.id=m.folder_id WHERE " + where
	if err := s.db.QueryRowContext(ctx, "SELECT count(*)"+join, args...).Scan(&total); err != nil {
		return MessagePage{}, fmt.Errorf("count mail messages: %w", err)
	}
	query := "SELECT m.body,m.thread_id" + join
	queryArgs := append([]any(nil), args...)
	comparison, direction := pageDateOrder(q.OldestFirst)
	if q.Cursor != "" {
		query += " AND (m.date" + comparison + "? OR (m.date=? AND m.id<?))"
		queryArgs = append(queryArgs, cursor.Date, cursor.Date, cursor.ID)
		q.Offset = 0
	}
	query += " ORDER BY m.date " + direction + ",m.id DESC LIMIT ? OFFSET ?"
	queryArgs = append(queryArgs, q.Limit+1, q.Offset)
	rows, err := s.db.QueryContext(ctx, query, queryArgs...)
	if err != nil {
		return MessagePage{}, fmt.Errorf("list mail messages: %w", err)
	}
	defer rows.Close()
	page := MessagePage{Messages: make([]Message, 0), Total: total, Limit: q.Limit, Offset: q.Offset}
	for rows.Next() {
		var b []byte
		var m Message
		var threadID string
		if err := rows.Scan(&b, &threadID); err != nil {
			return MessagePage{}, err
		}
		if err := unmarshal(b, &m); err != nil {
			return MessagePage{}, err
		}
		m.ThreadID = threadID
		page.Messages = append(page.Messages, m)
	}
	if err := rows.Err(); err != nil {
		return MessagePage{}, err
	}
	if len(page.Messages) > q.Limit {
		page.Messages = page.Messages[:q.Limit]
		last := page.Messages[len(page.Messages)-1]
		page.NextCursor = encodePageCursor(messagePageCursor{Date: timeNS(last.Date), ID: last.ID, OldestFirst: q.OldestFirst})
	}
	return page, nil
}

// Only the date changes direction. Equal timestamps keep their stable ID order.
func pageDateOrder(oldestFirst bool) (comparison, direction string) {
	if oldestFirst {
		return ">", "ASC"
	}
	return "<", "DESC"
}

type messagePageCursor struct {
	OldestFirst bool   `json:"o,omitempty"`
	Date        int64  `json:"d"`
	ID          string `json:"i"`
}

type threadPageCursor struct {
	OldestFirst bool   `json:"o,omitempty"`
	Date        int64  `json:"d"`
	AccountID   string `json:"a"`
	ThreadID    string `json:"t"`
}

func encodePageCursor(value any) string {
	body, err := marshal(value)
	if err != nil {
		return ""
	}
	return base64.RawURLEncoding.EncodeToString(body)
}

func decodePageCursor(value string, target any) error {
	if len(value) > 8192 {
		return errors.New("page cursor exceeds its size limit")
	}
	body, err := base64.RawURLEncoding.DecodeString(value)
	if err != nil {
		return err
	}
	return unmarshal(body, target)
}

func messageWhere(q MessageQuery, factsComplete bool) (string, []any) {
	parts := []string{"1=1"}
	args := make([]any, 0, 8)
	if q.AllowedAccountIDs != nil {
		if len(q.AllowedAccountIDs) == 0 {
			return "0=1", args
		}
		marks := strings.TrimRight(strings.Repeat("?,", len(q.AllowedAccountIDs)), ",")
		parts = append(parts, "m.account_id IN ("+marks+")")
		for _, id := range q.AllowedAccountIDs {
			args = append(args, id)
		}
	}
	if q.AccountID != "" {
		parts = append(parts, "m.account_id=?")
		args = append(args, q.AccountID)
	}
	if q.FolderID != "" {
		parts = append(parts, "m.folder_id=?")
		args = append(args, q.FolderID)
	}
	if q.Query != "" {
		parts = append(parts, `(m.subject LIKE ? ESCAPE '\' OR m.sender LIKE ? ESCAPE '\')`)
		v := "%" + escapeLike(q.Query) + "%"
		args = append(args, v, v)
	}
	if q.Sender != "" {
		parts = append(parts, `m.sender LIKE ? ESCAPE '\'`)
		args = append(args, "%"+escapeLike(q.Sender)+"%")
	}
	if q.Subject != "" {
		parts = append(parts, `m.subject LIKE ? ESCAPE '\'`)
		args = append(args, "%"+escapeLike(q.Subject)+"%")
	}
	// Older snapshots can contain either an attachment count or hydrated
	// metadata; embedded pictures do not count, as in the thread list.
	if q.HasAttachments {
		parts = append(parts, attachmentFilter(factsComplete))
	}
	if q.Recipient != "" {
		filter, values := recipientFilter(q.Recipient, factsComplete)
		parts = append(parts, filter)
		args = append(args, values...)
	}
	if !q.Since.IsZero() {
		parts = append(parts, "m.date>=?")
		args = append(args, timeNS(q.Since))
	}
	if !q.Before.IsZero() {
		parts = append(parts, "m.date<?")
		args = append(args, timeNS(q.Before))
	}
	if q.Unread || strings.EqualFold(q.View, "unread") {
		parts = append(parts, "m.unread=1")
	}
	if q.Starred || strings.EqualFold(q.View, "starred") {
		parts = append(parts, "m.starred=1")
	}
	if q.Snoozed || strings.EqualFold(q.View, "snoozed") {
		parts = append(parts, "m.snoozed_until>?")
		args = append(args, timeNS(time.Now()))
	} else if !strings.EqualFold(q.View, "all") {
		parts = append(parts, "m.snoozed_until<=?")
		args = append(args, timeNS(time.Now()))
	}
	if strings.EqualFold(q.View, "inbox") {
		// Resolved once per statement, so no row needs a folder lookup.
		parts = append(parts, "(m.account_id,m.folder_id) IN (SELECT account_id,id FROM mailer_folders WHERE lower(kind)='inbox')")
	}
	return strings.Join(parts, " AND "), args
}

func escapeLike(s string) string {
	return strings.NewReplacer("\\", "\\\\", "%", "\\%", "_", "\\_").Replace(s)
}

func (s *Store) QueryThreads(ctx context.Context, q MessageQuery) ([]Thread, int, error) {
	page, err := s.QueryThreadPage(ctx, q)
	if err != nil {
		return nil, 0, err
	}
	return page.Threads, page.Total, nil
}

// threadIndex picks the covering index of a thread page. Search and the
// attachment and recipient filters need columns the narrower list index leaves out.
func threadIndex(q MessageQuery) string {
	if q.Query != "" || q.Sender != "" || q.Subject != "" || q.HasAttachments || q.Recipient != "" {
		return "mailer_messages_filter"
	}
	return "mailer_messages_list"
}

func (s *Store) QueryThreadPage(ctx context.Context, q MessageQuery) (ThreadPage, error) {
	if q.Limit <= 0 || q.Limit > 200 {
		q.Limit = 50
	}
	if q.Offset < 0 {
		q.Offset = 0
	}
	where, args := messageWhere(q, s.factsComplete.Load())
	// A covering index answers both statements without reading message rows,
	// except for mail whose attachment and recipient facts are still missing.
	from := " FROM mailer_messages m INDEXED BY " + threadIndex(q) + " WHERE " + where
	page := ThreadPage{Threads: make([]Thread, 0), Limit: q.Limit, Offset: q.Offset}
	query := "SELECT m.account_id,m.thread_id,COUNT(*),SUM(m.unread),MAX(m.date)" + from + " GROUP BY m.account_id,m.thread_id"
	queryArgs := append([]any(nil), args...)
	comparison, direction := pageDateOrder(q.OldestFirst)
	if q.Cursor != "" {
		var cursor threadPageCursor
		if err := decodePageCursor(q.Cursor, &cursor); err != nil || cursor.AccountID == "" || cursor.ThreadID == "" || cursor.OldestFirst != q.OldestFirst {
			return ThreadPage{}, fmt.Errorf("%w: invalid thread cursor", ErrInvalid)
		}
		query += " HAVING (MAX(m.date)" + comparison + "? OR (MAX(m.date)=? AND (m.account_id>? OR (m.account_id=? AND m.thread_id>?))))"
		queryArgs = append(queryArgs, cursor.Date, cursor.Date, cursor.AccountID, cursor.AccountID, cursor.ThreadID)
		q.Offset = 0
	}
	query += " ORDER BY MAX(m.date) " + direction + ",m.account_id,m.thread_id LIMIT ? OFFSET ?"
	queryArgs = append(queryArgs, q.Limit+1, q.Offset)
	// The total runs beside the page query; each takes its own connection.
	type counted struct {
		total int
		err   error
	}
	counting := make(chan counted, 1)
	go func() {
		var c counted
		c.err = s.db.QueryRowContext(ctx, "SELECT count(*) FROM (SELECT m.account_id,m.thread_id"+from+" GROUP BY m.account_id,m.thread_id)", args...).Scan(&c.total)
		counting <- c
	}()
	rows, err := s.db.QueryContext(ctx, query, queryArgs...)
	if err != nil {
		return ThreadPage{}, fmt.Errorf("list mail threads: %w", err)
	}
	for rows.Next() {
		var t Thread
		var unread int
		var date int64
		if err := rows.Scan(&t.AccountID, &t.ID, &t.Count, &unread, &date); err != nil {
			rows.Close()
			return ThreadPage{}, err
		}
		t.UnreadCount = unread
		t.Unread = unread > 0
		t.LastMessageAt = fromNS(date)
		page.Threads = append(page.Threads, t)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return ThreadPage{}, err
	}
	_ = rows.Close()
	count := <-counting
	if count.err != nil {
		return ThreadPage{}, fmt.Errorf("count mail threads: %w", count.err)
	}
	page.Total = count.total
	if len(page.Threads) > q.Limit {
		page.Threads = page.Threads[:q.Limit]
		last := page.Threads[len(page.Threads)-1]
		page.NextCursor = encodePageCursor(threadPageCursor{Date: timeNS(last.LastMessageAt), AccountID: last.AccountID, ThreadID: last.ID, OldestFirst: q.OldestFirst})
	}
	previewWhere, previewArgs := where, args
	if q.HasAttachments || q.Recipient != "" {
		// A few rows are cheaper to check one by one than to collect every
		// matching message once more.
		previewWhere, previewArgs = messageWhere(q, false)
	}
	if err := s.loadPreviews(ctx, page.Threads, previewWhere, previewArgs); err != nil {
		return ThreadPage{}, err
	}
	for i := range page.Threads {
		// The row previews the most recent matching message. Opening it still
		// loads the complete conversation through GetThread.
		t := &page.Threads[i]
		messages := t.Messages
		if len(messages) > 0 {
			latest := messages[len(messages)-1]
			t.Subject = latest.Subject
			t.Preview = messagePreview(latest)
		}
		for _, m := range messages {
			for _, p := range append(append(append([]string{}, m.To...), m.CC...), m.From) {
				if p != "" && !contains(t.Participants, p) {
					t.Participants = append(t.Participants, p)
				}
			}
		}
	}
	if err := s.countConversations(ctx, page.Threads); err != nil {
		return ThreadPage{}, err
	}
	return page, nil
}

// countConversations sets ConversationCount for one page of threads in a single
// query. Like GetThread it counts every stored mail of a conversation, in any
// folder including trash and junk, snoozed ones and copies included.
func (s *Store) countConversations(ctx context.Context, threads []Thread) error {
	if len(threads) == 0 {
		return nil
	}
	type conversation struct{ account, thread string }
	rowsOf := make(map[conversation]int, len(threads))
	for i, t := range threads {
		rowsOf[conversation{t.AccountID, t.ID}] = i
	}
	marks, args := threadKeys(threads)
	// CROSS JOIN keeps the page as the outer loop, one index range per thread.
	rows, err := s.db.QueryContext(ctx, `WITH wanted(account_id,thread_id) AS (VALUES `+marks+`)
SELECT m.account_id,m.thread_id,COUNT(*),MAX(m.starred),MAX(m.snoozed_until) FROM wanted w
CROSS JOIN mailer_messages m INDEXED BY mailer_messages_thread ON m.account_id=w.account_id AND m.thread_id=w.thread_id
GROUP BY m.account_id,m.thread_id`, args...)
	if err != nil {
		return fmt.Errorf("count mail conversation lengths: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var c conversation
		var count int
		var snoozed int64
		var starred bool
		if err := rows.Scan(&c.account, &c.thread, &count, &starred, &snoozed); err != nil {
			return fmt.Errorf("read mail conversation length: %w", err)
		}
		if i, ok := rowsOf[c]; ok {
			threads[i].ConversationCount = count
			threads[i].Starred = starred
			threads[i].SnoozedUntil = fromNS(snoozed)
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("count mail conversation lengths: %w", err)
	}
	return nil
}

// threadKeys returns "(?,?),..." and the account and thread of every thread.
// A page has at most 200 threads, far below the SQLite bind limit.
func threadKeys(threads []Thread) (string, []any) {
	args := make([]any, 0, 2*len(threads))
	for _, t := range threads {
		args = append(args, t.AccountID, t.ID)
	}
	return strings.TrimRight(strings.Repeat("(?,?),", len(threads)), ","), args
}

// skippedJSON leaves a stored field out while decoding.
type skippedJSON struct{}

func (*skippedJSON) UnmarshalJSON([]byte) error { return nil }

// loadPreviews fills Messages for one page of threads in a single query, with
// the mails matching the view in date order. List rows never show the HTML
// body, so it is not decoded; GetThread returns complete messages.
func (s *Store) loadPreviews(ctx context.Context, threads []Thread, where string, whereArgs []any) error {
	if len(threads) == 0 {
		return nil
	}
	type conversation struct{ account, thread string }
	rowsOf := make(map[conversation]int, len(threads))
	for i := range threads {
		rowsOf[conversation{threads[i].AccountID, threads[i].ID}] = i
		threads[i].Messages = make([]Message, 0)
	}
	marks, args := threadKeys(threads)
	// CROSS JOIN keeps the page as the outer loop, one index range per thread.
	rows, err := s.db.QueryContext(ctx, `WITH wanted(account_id,thread_id) AS (VALUES `+marks+`)
SELECT m.account_id,m.thread_id,m.body FROM wanted w
CROSS JOIN mailer_messages m INDEXED BY mailer_messages_thread ON m.account_id=w.account_id AND m.thread_id=w.thread_id
WHERE `+where+` ORDER BY m.account_id,m.thread_id,m.date,m.id`, append(args, whereArgs...)...)
	if err != nil {
		return fmt.Errorf("load mail previews: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var c conversation
		var body sql.RawBytes
		if err := rows.Scan(&c.account, &c.thread, &body); err != nil {
			return fmt.Errorf("read mail preview: %w", err)
		}
		var stored struct {
			Message
			HTML skippedJSON `json:"html"`
		}
		if err := unmarshal(body, &stored); err != nil {
			return err
		}
		stored.Message.ThreadID = c.thread
		if i, ok := rowsOf[c]; ok {
			threads[i].Messages = append(threads[i].Messages, stored.Message)
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("load mail previews: %w", err)
	}
	return nil
}

// ThreadCounts counts conversations of the accounts stored as linked and
// enabled. Service.ThreadCounts applies the current source and settings state.
func (s *Store) ThreadCounts(ctx context.Context, now time.Time) (ThreadCounts, error) {
	accounts, err := s.LinkedAccounts(ctx)
	if err != nil {
		return ThreadCounts{}, err
	}
	ids := make([]string, 0, len(accounts))
	for _, account := range accounts {
		if !account.Disabled {
			ids = append(ids, account.ID)
		}
	}
	return s.threadCounts(ctx, now, ids)
}

// threadCountsQuery returns one row per folder and conversation that has unread
// or snoozed mail. It selects indexed columns only, never stored content.
func threadCountsQuery(now time.Time, accountIDs []string) (string, []any) {
	at := timeNS(now)
	args := []any{at, at}
	for _, id := range accountIDs {
		args = append(args, id)
	}
	args = append(args, at)
	marks := strings.TrimRight(strings.Repeat("?,", len(accountIDs)), ",")
	return `SELECT m.account_id,m.folder_id,m.thread_id,lower(COALESCE(f.kind,'')),
MAX(m.unread=1 AND m.snoozed_until<=?),MAX(m.snoozed_until>?)
FROM mailer_messages m LEFT JOIN mailer_folders f ON f.account_id=m.account_id AND f.id=m.folder_id
WHERE m.account_id IN (` + marks + `) AND (m.unread=1 OR m.snoozed_until>?)
GROUP BY m.account_id,m.thread_id,m.folder_id`, args
}

func (s *Store) threadCounts(ctx context.Context, now time.Time, accountIDs []string) (ThreadCounts, error) {
	counts := ThreadCounts{Folders: map[string]map[string]int{}}
	if len(accountIDs) == 0 {
		return counts, nil
	}
	query, args := threadCountsQuery(now, accountIDs)
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return ThreadCounts{}, fmt.Errorf("count mail conversations: %w", err)
	}
	defer rows.Close()
	type conversation struct{ account, thread string }
	inbox := map[conversation]struct{}{}
	snoozed := map[conversation]struct{}{}
	for rows.Next() {
		var c conversation
		var folder, kind string
		var unread, asleep bool
		if err := rows.Scan(&c.account, &folder, &c.thread, &kind, &unread, &asleep); err != nil {
			return ThreadCounts{}, fmt.Errorf("read mail conversation count: %w", err)
		}
		if asleep {
			snoozed[c] = struct{}{}
		}
		if !unread {
			continue
		}
		if counts.Folders[c.account] == nil {
			counts.Folders[c.account] = map[string]int{}
		}
		counts.Folders[c.account][folder]++
		if kind == "inbox" {
			inbox[c] = struct{}{}
		}
	}
	if err := rows.Err(); err != nil {
		return ThreadCounts{}, fmt.Errorf("count mail conversations: %w", err)
	}
	counts.InboxUnread, counts.Snoozed = len(inbox), len(snoozed)
	return counts, nil
}

func messagePreview(m Message) string {
	v := strings.TrimSpace(m.Snippet)
	if v == "" {
		v = strings.TrimSpace(m.Text)
	}
	if v == "" {
		v = strings.TrimSpace(m.Subject)
	}
	r := []rune(v)
	if len(r) > 180 {
		return string(r[:180])
	}
	return v
}

func (s *Store) SetSnooze(ctx context.Context, id string, until time.Time) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var b []byte
	if err := tx.QueryRowContext(ctx, "SELECT body FROM mailer_messages WHERE id=?", id).Scan(&b); errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	} else if err != nil {
		return err
	}
	var m Message
	if err := unmarshal(b, &m); err != nil {
		return err
	}
	m.SnoozedUntil = until.UTC()
	b, err = marshal(m)
	if err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, "UPDATE mailer_messages SET snoozed_until=?,body=? WHERE id=?", timeNS(until), b, id); err != nil {
		return fmt.Errorf("update snooze state: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return nil
}

func (s *Store) SetLabels(ctx context.Context, id string, labels []string) error {
	var b []byte
	err := s.db.QueryRowContext(ctx, "SELECT body FROM mailer_messages WHERE id=?", id).Scan(&b)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	var m Message
	if err := unmarshal(b, &m); err != nil {
		return err
	}
	m.Labels = labels
	labelsBlob, err := marshal(labels)
	if err != nil {
		return err
	}
	b, err = marshal(m)
	if err != nil {
		return err
	}
	if _, err = s.db.ExecContext(ctx, "UPDATE mailer_messages SET labels=?,body=? WHERE id=?", labelsBlob, b, id); err != nil {
		return fmt.Errorf("save mail labels: %w", err)
	}
	return nil
}

func (s *Store) SetMessageFlags(ctx context.Context, id string, unread, starred bool) error {
	var b []byte
	err := s.db.QueryRowContext(ctx, "SELECT body FROM mailer_messages WHERE id=?", id).Scan(&b)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	var m Message
	if err := unmarshal(b, &m); err != nil {
		return err
	}
	m.Unread = unread
	m.Starred = starred
	b, err = marshal(m)
	if err != nil {
		return err
	}
	if _, err = s.db.ExecContext(ctx, "UPDATE mailer_messages SET unread=?,starred=?,body=? WHERE id=?", unread, starred, b, id); err != nil {
		return fmt.Errorf("save mail flags: %w", err)
	}
	return nil
}

// lockMessageRow takes SQLite's write lock for the row before any read in the
// transaction. The pool does not use _txlock=immediate, so a deferred
// SELECT-then-UPDATE transaction can fail with SQLITE_BUSY (stale snapshot)
// when another writer commits in between; writing first avoids that.
func lockMessageRow(ctx context.Context, tx *sql.Tx, id string) error {
	res, err := tx.ExecContext(ctx, "UPDATE mailer_messages SET id=id WHERE id=?", id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// MergeMessageContent persists provider-fetched content (text, html, snippet,
// attachments, raw, counts) onto the CURRENT stored row inside one
// transaction, so concurrent state mutations (folder, flags, labels, snooze)
// survive. The cache budget is checked in the same transaction. It returns
// the merged message; with ErrStorageFull the merged message is still
// returned but nothing is persisted.
func (s *Store) MergeMessageContent(ctx context.Context, content Message, maxCacheBytes int64) (Message, error) {
	if maxCacheBytes <= 0 {
		maxCacheBytes = defaultMailCacheBytes
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Message{}, err
	}
	defer tx.Rollback()
	if err := lockMessageRow(ctx, tx, content.ID); err != nil {
		return Message{}, err
	}
	var body, raw []byte
	var threadID string
	if err := tx.QueryRowContext(ctx, "SELECT body,raw,thread_id FROM mailer_messages WHERE id=?", content.ID).Scan(&body, &raw, &threadID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return Message{}, ErrNotFound
		}
		return Message{}, fmt.Errorf("read mail message: %w", err)
	}
	var cur Message
	if err := unmarshal(body, &cur); err != nil {
		return Message{}, err
	}
	cur.ThreadID = threadID
	oldRaw := int64(len(raw))
	cur.Raw = raw
	if content.Text != "" {
		cur.Text = content.Text
	}
	if content.HTML != "" {
		cur.HTML = content.HTML
	}
	if content.Snippet != "" {
		cur.Snippet = content.Snippet
	}
	if content.Attachments != nil {
		cur.Attachments = content.Attachments
	}
	if content.AttachmentCount > 0 {
		cur.AttachmentCount = content.AttachmentCount
	}
	if content.HTMLSkipped {
		cur.HTMLSkipped = true
	}
	if content.ReadError != "" {
		cur.ReadError = content.ReadError
	}
	if len(content.Raw) > 0 {
		cur.Raw = content.Raw
	}
	newBody, err := marshal(cur)
	if err != nil {
		return Message{}, err
	}
	var used int64
	if err := tx.QueryRowContext(ctx, "SELECT COALESCE(SUM(length(raw)+length(body)),0) FROM mailer_messages").Scan(&used); err != nil {
		return Message{}, fmt.Errorf("check mail cache budget: %w", err)
	}
	delta := int64(len(cur.Raw)) + int64(len(newBody)) - oldRaw - int64(len(body))
	if delta > 0 && used+delta > maxCacheBytes {
		return cur, ErrStorageFull
	}
	if _, err := tx.ExecContext(ctx, "UPDATE mailer_messages SET body=?,raw=CASE WHEN length(?)>0 THEN ? ELSE raw END WHERE id=?", newBody, nullIfEmpty(cur.Raw), nullIfEmpty(cur.Raw), content.ID); err != nil {
		return Message{}, fmt.Errorf("update indexed message content: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return Message{}, err
	}
	return cur, nil
}

// UpdateMessageState applies mutate to the freshly stored message state and
// writes back only folder, flags, labels and snooze, so concurrent mutations
// of different fields survive and body/raw are never rewritten from a stale
// snapshot. mutate must not call into the store.
func (s *Store) UpdateMessageState(ctx context.Context, id string, mutate func(*Message)) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := lockMessageRow(ctx, tx, id); err != nil {
		return err
	}
	var b []byte
	var threadID string
	err = tx.QueryRowContext(ctx, "SELECT body,thread_id FROM mailer_messages WHERE id=?", id).Scan(&b, &threadID)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	var m Message
	if err := unmarshal(b, &m); err != nil {
		return err
	}
	m.ThreadID = threadID
	mutate(&m)
	labels, err := marshal(m.Labels)
	if err != nil {
		return err
	}
	body, err := marshal(m)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "UPDATE mailer_messages SET folder_id=?,remote_id=?,unread=?,starred=?,labels=?,snoozed_until=?,body=? WHERE id=?", m.FolderID, m.RemoteID, m.Unread, m.Starred, labels, timeNS(m.SnoozedUntil), body, id); err != nil {
		return fmt.Errorf("update indexed message state: %w", err)
	}
	return tx.Commit()
}

func (s *Store) UpdateMessage(ctx context.Context, m Message) error {
	labels, err := marshal(m.Labels)
	if err != nil {
		return err
	}
	body, err := marshal(m)
	if err != nil {
		return err
	}
	res, err := s.db.ExecContext(ctx, "UPDATE mailer_messages SET folder_id=?,thread_id=?,subject=?,sender=?,date=?,unread=?,starred=?,labels=?,snoozed_until=?,body=?,raw=CASE WHEN length(?)>0 THEN ? ELSE raw END WHERE id=?", m.FolderID, m.ThreadID, m.Subject, m.From, timeNS(m.Date), m.Unread, m.Starred, labels, timeNS(m.SnoozedUntil), body, nullIfEmpty(m.Raw), nullIfEmpty(m.Raw), m.ID)
	if err != nil {
		return fmt.Errorf("update indexed message: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) DeleteMessage(ctx context.Context, id string) error {
	_, _ = s.db.ExecContext(ctx, "DELETE FROM mailer_message_refs WHERE message_id=?", id)
	res, err := s.db.ExecContext(ctx, "DELETE FROM mailer_messages WHERE id=?", id)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) DeleteRemoteMessages(ctx context.Context, accountID, folderID string, remoteIDs []string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, id := range remoteIDs {
		if _, err := tx.ExecContext(ctx, "DELETE FROM mailer_message_refs WHERE account_id=? AND message_id IN (SELECT id FROM mailer_messages WHERE account_id=? AND folder_id=? AND remote_id=?)", accountID, accountID, folderID, id); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM mailer_messages WHERE account_id=? AND folder_id=? AND remote_id=?", accountID, folderID, id); err != nil {
			return fmt.Errorf("remove deleted remote message from index: %w", err)
		}
	}
	return tx.Commit()
}

func (s *Store) DeleteFolderMessages(ctx context.Context, accountID, folderID string) error {
	if _, err := s.db.ExecContext(ctx, "DELETE FROM mailer_message_refs WHERE account_id=? AND message_id IN (SELECT id FROM mailer_messages WHERE account_id=? AND folder_id=?)", accountID, accountID, folderID); err != nil {
		return err
	}
	if _, err := s.db.ExecContext(ctx, "DELETE FROM mailer_messages WHERE account_id=? AND folder_id=?", accountID, folderID); err != nil {
		return fmt.Errorf("clear stale remote folder index: %w", err)
	}
	return nil
}

func (s *Store) BeginRemoteSnapshot(ctx context.Context, accountID, folderID string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, "DELETE FROM mailer_snapshot_seen WHERE account_id=? AND folder_id=?", accountID, folderID); err != nil {
		return fmt.Errorf("start remote folder snapshot: %w", err)
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO mailer_snapshots(account_id,folder_id,active) VALUES(?,?,1) ON CONFLICT(account_id,folder_id) DO UPDATE SET active=1", accountID, folderID); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) RemoteSnapshotActive(ctx context.Context, accountID, folderID string) (bool, error) {
	var active bool
	err := s.db.QueryRowContext(ctx, "SELECT active FROM mailer_snapshots WHERE account_id=? AND folder_id=?", accountID, folderID).Scan(&active)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return active, err
}

func (s *Store) MarkRemoteSnapshotSeen(ctx context.Context, accountID, folderID string, remoteIDs []string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, remoteID := range remoteIDs {
		if remoteID == "" {
			continue
		}
		if _, err := tx.ExecContext(ctx, "INSERT OR IGNORE INTO mailer_snapshot_seen(account_id,folder_id,remote_id) VALUES(?,?,?)", accountID, folderID, remoteID); err != nil {
			return fmt.Errorf("record remote folder snapshot item: %w", err)
		}
	}
	return tx.Commit()
}

func (s *Store) FinishRemoteSnapshot(ctx context.Context, accountID, folderID string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `DELETE FROM mailer_messages AS m WHERE m.account_id=? AND m.folder_id=? AND NOT EXISTS (
SELECT 1 FROM mailer_snapshot_seen AS seen WHERE seen.account_id=m.account_id AND seen.folder_id=m.folder_id AND seen.remote_id=m.remote_id)`, accountID, folderID); err != nil {
		return fmt.Errorf("reconcile remote folder snapshot: %w", err)
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM mailer_snapshot_seen WHERE account_id=? AND folder_id=?", accountID, folderID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM mailer_snapshots WHERE account_id=? AND folder_id=?", accountID, folderID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM mailer_message_refs WHERE account_id=? AND NOT EXISTS (SELECT 1 FROM mailer_messages m WHERE m.id=mailer_message_refs.message_id)", accountID); err != nil {
		return err
	}
	return tx.Commit()
}

func nullIfEmpty(value []byte) any {
	if len(value) == 0 {
		return nil
	}
	return value
}

func contains(values []string, want string) bool {
	for _, v := range values {
		if v == want {
			return true
		}
	}
	return false
}
