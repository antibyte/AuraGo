package memory

import (
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func newTestSTM(t *testing.T) *SQLiteMemory {
	t.Helper()
	dir := t.TempDir()
	dbPath := filepath.Join(dir, "test.db")
	stm, err := NewSQLiteMemory(dbPath, slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelWarn})))
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	t.Cleanup(func() { stm.Close() })
	return stm
}

func TestGetUnreadNotificationsHidesWeeklyMemoryReflection(t *testing.T) {
	stm := newTestSTM(t)

	if err := stm.AddNotification("Morning briefing: coffee and tasks"); err != nil {
		t.Fatalf("AddNotification normal: %v", err)
	}
	if err := stm.AddNotification("Weekly memory reflection: internal curator backlog details"); err != nil {
		t.Fatalf("AddNotification weekly reflection: %v", err)
	}

	notifications, err := stm.GetUnreadNotifications()
	if err != nil {
		t.Fatalf("GetUnreadNotifications: %v", err)
	}
	if len(notifications) != 1 {
		t.Fatalf("notifications = %#v, want only user-facing notification", notifications)
	}
	if notifications[0] != "Morning briefing: coffee and tasks" {
		t.Fatalf("notification = %q, want morning briefing", notifications[0])
	}

	var hiddenUnread int
	err = stm.db.QueryRow(`SELECT COUNT(*) FROM system_notifications WHERE is_read = 0 AND content LIKE 'Weekly memory reflection:%'`).Scan(&hiddenUnread)
	if err != nil {
		t.Fatalf("count hidden unread notifications: %v", err)
	}
	if hiddenUnread != 0 {
		t.Fatalf("hidden unread weekly reflection notifications = %d, want 0", hiddenUnread)
	}
}

func TestSystemNotificationsAreTypedIdempotentAndReadByID(t *testing.T) {
	stm := newTestSTM(t)
	note := SystemNotification{
		Type:     "morning_briefing",
		Title:    "Morning briefing",
		Message:  "Maintenance completed",
		Data:     map[string]interface{}{"status": "completed"},
		SourceID: "maintenance:2026-08-29T04:00:00Z",
	}
	firstID, created, err := stm.AddSystemNotification(note)
	if err != nil || !created {
		t.Fatalf("first AddSystemNotification = id:%d created:%v err:%v", firstID, created, err)
	}
	secondID, created, err := stm.AddSystemNotification(note)
	if err != nil || created || secondID != firstID {
		t.Fatalf("idempotent AddSystemNotification = id:%d created:%v err:%v", secondID, created, err)
	}
	legacyID, _, err := stm.AddSystemNotification(SystemNotification{Type: "legacy", Message: "legacy notice"})
	if err != nil {
		t.Fatalf("add legacy notification: %v", err)
	}
	meshCoreID, _, err := stm.AddSystemNotification(SystemNotification{Type: "meshcore_message", Message: "MeshCore inbox"})
	if err != nil {
		t.Fatalf("add legacy MeshCore notification: %v", err)
	}

	all, err := stm.GetUnreadSystemNotifications()
	if err != nil || len(all) != 2 {
		t.Fatalf("unread typed notifications = %#v, err:%v", all, err)
	}
	if all[0].Type != "morning_briefing" || all[0].Data["status"] != "completed" {
		t.Fatalf("typed notification = %#v", all[0])
	}
	var meshCoreRead bool
	if err := stm.db.QueryRow(`SELECT is_read FROM system_notifications WHERE id = ?`, meshCoreID).Scan(&meshCoreRead); err != nil || !meshCoreRead {
		t.Fatalf("legacy MeshCore notification was not hidden and acknowledged: read=%v err=%v", meshCoreRead, err)
	}
	if err := stm.MarkNotificationsReadByIDs([]int64{firstID}); err != nil {
		t.Fatalf("MarkNotificationsReadByIDs: %v", err)
	}
	remaining, err := stm.GetUnreadSystemNotifications()
	if err != nil || len(remaining) != 1 || remaining[0].ID != legacyID {
		t.Fatalf("remaining notifications = %#v, err:%v", remaining, err)
	}
}

func TestCreateChatSession(t *testing.T) {
	stm := newTestSTM(t)

	sess, err := stm.CreateChatSession()
	if err != nil {
		t.Fatalf("CreateChatSession: %v", err)
	}
	if sess.ID == "" {
		t.Fatal("expected non-empty session ID")
	}
	if sess.Preview != "" {
		t.Fatalf("expected empty preview, got %q", sess.Preview)
	}
	if sess.MessageCount != 0 {
		t.Fatalf("expected 0 messages, got %d", sess.MessageCount)
	}
}

func TestListChatSessions(t *testing.T) {
	stm := newTestSTM(t)

	// Should have at least the default session from EnsureDefaultSession
	sessions, err := stm.ListChatSessions()
	if err != nil {
		t.Fatalf("ListChatSessions: %v", err)
	}
	if len(sessions) < 1 {
		t.Fatal("expected at least 1 session (default)")
	}

	// Create additional sessions
	_, _ = stm.CreateChatSession()
	_, _ = stm.CreateChatSession()

	sessions, err = stm.ListChatSessions()
	if err != nil {
		t.Fatalf("ListChatSessions after create: %v", err)
	}
	if len(sessions) != 3 {
		t.Fatalf("expected 3 sessions, got %d", len(sessions))
	}

	// All sessions should have valid IDs
	for _, s := range sessions {
		if s.ID == "" {
			t.Fatal("found session with empty ID")
		}
	}
}

func TestListChatSessionsExcludesHeartbeatSession(t *testing.T) {
	stm := newTestSTM(t)
	now := "2026-04-27 01:40:00"
	_, err := stm.db.Exec(
		`INSERT INTO chat_sessions (id, preview, created_at, last_active_at, message_count) VALUES (?, ?, ?, ?, ?)`,
		"heartbeat", "[SYSTEM HEARTBEAT]", now, now, 2,
	)
	if err != nil {
		t.Fatalf("insert heartbeat chat session: %v", err)
	}

	sessions, err := stm.ListChatSessions()
	if err != nil {
		t.Fatalf("ListChatSessions: %v", err)
	}
	for _, sess := range sessions {
		if sess.ID == "heartbeat" {
			t.Fatalf("heartbeat session should not be listed: %+v", sessions)
		}
	}
}

func TestListChatSessionsExcludesSpaceAgentBridgeSession(t *testing.T) {
	stm := newTestSTM(t)
	now := "2026-04-27 01:40:00"
	_, err := stm.db.Exec(
		`INSERT INTO chat_sessions (id, preview, created_at, last_active_at, message_count) VALUES (?, ?, ?, ?, ?)`,
		"space-agent-bridge", "Space Agent sent this bridge question", now, now, 1,
	)
	if err != nil {
		t.Fatalf("insert bridge chat session: %v", err)
	}

	sessions, err := stm.ListChatSessions()
	if err != nil {
		t.Fatalf("ListChatSessions: %v", err)
	}
	for _, sess := range sessions {
		if sess.ID == "space-agent-bridge" {
			t.Fatalf("space-agent bridge session should not be listed: %+v", sessions)
		}
	}
}

func TestGetChatSession(t *testing.T) {
	stm := newTestSTM(t)

	sess, err := stm.CreateChatSession()
	if err != nil {
		t.Fatalf("CreateChatSession: %v", err)
	}

	got, err := stm.GetChatSession(sess.ID)
	if err != nil {
		t.Fatalf("GetChatSession: %v", err)
	}
	if got == nil {
		t.Fatal("expected session, got nil")
	}
	if got.ID != sess.ID {
		t.Fatalf("expected ID %s, got %s", sess.ID, got.ID)
	}

	// Non-existent session
	missing, err := stm.GetChatSession("nonexistent")
	if err != nil {
		t.Fatalf("GetChatSession nonexistent: %v", err)
	}
	if missing != nil {
		t.Fatal("expected nil for nonexistent session")
	}
}

func TestUpdateChatSessionPreview(t *testing.T) {
	stm := newTestSTM(t)

	sess, _ := stm.CreateChatSession()

	// Insert a user message
	_, err := stm.InsertMessage(sess.ID, "user", "Hello, this is a test message", false, false)
	if err != nil {
		t.Fatalf("InsertMessage: %v", err)
	}

	err = stm.UpdateChatSessionPreview(sess.ID)
	if err != nil {
		t.Fatalf("UpdateChatSessionPreview: %v", err)
	}

	got, _ := stm.GetChatSession(sess.ID)
	if got.Preview != "Hello, this is a test message" {
		t.Fatalf("expected preview 'Hello, this is a test message', got %q", got.Preview)
	}
	if got.MessageCount != 1 {
		t.Fatalf("expected 1 message, got %d", got.MessageCount)
	}
}

func TestUpdateChatSessionPreviewIgnoresHeartbeatPrompts(t *testing.T) {
	stm := newTestSTM(t)

	sess, _ := stm.CreateChatSession()
	_, _ = stm.InsertMessage(sess.ID, "user", "[SYSTEM HEARTBEAT] Automated wake-up check at 01:40.", false, false)
	_, _ = stm.InsertMessage(sess.ID, "user", "real user message", false, false)

	err := stm.UpdateChatSessionPreview(sess.ID)
	if err != nil {
		t.Fatalf("UpdateChatSessionPreview: %v", err)
	}

	got, _ := stm.GetChatSession(sess.ID)
	if got.Preview != "real user message" {
		t.Fatalf("expected real message preview, got %q", got.Preview)
	}
	if got.MessageCount != 1 {
		t.Fatalf("expected leaked heartbeat prompt excluded from count, got %d", got.MessageCount)
	}
}

func TestUpdateChatSessionPreviewIgnoresSpaceAgentBridgePrompts(t *testing.T) {
	stm := newTestSTM(t)

	sess, _ := stm.CreateChatSession()
	_, _ = stm.InsertMessage(sess.ID, "user", "Space Agent sent this bridge question to AuraGo.\n\nQuestion:\ninternal routing task", false, false)
	_, _ = stm.InsertMessage(sess.ID, "user", "real user message", false, false)

	err := stm.UpdateChatSessionPreview(sess.ID)
	if err != nil {
		t.Fatalf("UpdateChatSessionPreview: %v", err)
	}

	got, _ := stm.GetChatSession(sess.ID)
	if got.Preview != "real user message" {
		t.Fatalf("expected real message preview, got %q", got.Preview)
	}
	if got.MessageCount != 1 {
		t.Fatalf("expected leaked bridge prompt excluded from count, got %d", got.MessageCount)
	}
}

func TestUpdateChatSessionPreviewClearsHeartbeatSession(t *testing.T) {
	stm := newTestSTM(t)
	now := "2026-04-27 01:40:00"
	_, err := stm.db.Exec(
		`INSERT INTO chat_sessions (id, preview, created_at, last_active_at, message_count) VALUES (?, ?, ?, ?, ?)`,
		"heartbeat", "[SYSTEM HEARTBEAT]", now, now, 2,
	)
	if err != nil {
		t.Fatalf("insert heartbeat chat session: %v", err)
	}

	err = stm.UpdateChatSessionPreview("heartbeat")
	if err != nil {
		t.Fatalf("UpdateChatSessionPreview heartbeat: %v", err)
	}

	got, _ := stm.GetChatSession("heartbeat")
	if got == nil {
		t.Fatal("expected heartbeat session to exist")
	}
	if got.Preview != "" {
		t.Fatalf("expected heartbeat preview cleared, got %q", got.Preview)
	}
	if got.MessageCount != 0 {
		t.Fatalf("expected heartbeat count cleared, got %d", got.MessageCount)
	}
}

func TestUpdateChatSessionPreviewClearsSpaceAgentBridgeSession(t *testing.T) {
	stm := newTestSTM(t)
	now := "2026-04-27 01:40:00"
	_, err := stm.db.Exec(
		`INSERT INTO chat_sessions (id, preview, created_at, last_active_at, message_count) VALUES (?, ?, ?, ?, ?)`,
		"space-agent-bridge", "Space Agent sent this bridge question", now, now, 2,
	)
	if err != nil {
		t.Fatalf("insert bridge chat session: %v", err)
	}

	err = stm.UpdateChatSessionPreview("space-agent-bridge")
	if err != nil {
		t.Fatalf("UpdateChatSessionPreview bridge: %v", err)
	}

	got, _ := stm.GetChatSession("space-agent-bridge")
	if got == nil {
		t.Fatal("expected bridge session to exist")
	}
	if got.Preview != "" {
		t.Fatalf("expected bridge preview cleared, got %q", got.Preview)
	}
	if got.MessageCount != 0 {
		t.Fatalf("expected bridge count cleared, got %d", got.MessageCount)
	}
}

func TestUpdateChatSessionPreviewTruncation(t *testing.T) {
	stm := newTestSTM(t)

	sess, _ := stm.CreateChatSession()

	longMsg := ""
	for i := 0; i < 20; i++ {
		longMsg += "abcdefghij"
	}
	_, _ = stm.InsertMessage(sess.ID, "user", longMsg, false, false)
	_ = stm.UpdateChatSessionPreview(sess.ID)

	got, _ := stm.GetChatSession(sess.ID)
	if len(got.Preview) > 80 {
		t.Fatalf("expected preview <= 80 chars, got %d: %q", len(got.Preview), got.Preview)
	}
	if got.Preview[len(got.Preview)-3:] != "..." {
		t.Fatalf("expected truncated preview to end with '...', got %q", got.Preview)
	}
}

func TestDeleteChatSession(t *testing.T) {
	stm := newTestSTM(t)

	sess, _ := stm.CreateChatSession()
	_, _ = stm.InsertMessage(sess.ID, "user", "test", false, false)

	err := stm.DeleteChatSession(sess.ID)
	if err != nil {
		t.Fatalf("DeleteChatSession: %v", err)
	}

	got, _ := stm.GetChatSession(sess.ID)
	if got != nil {
		t.Fatal("expected nil after delete")
	}

	// Messages should also be gone
	msgs, err := stm.GetSessionMessages(sess.ID)
	if err != nil {
		t.Fatalf("GetSessionMessages after delete: %v", err)
	}
	if len(msgs) != 0 {
		t.Fatalf("expected 0 messages after delete, got %d", len(msgs))
	}
}

func TestClearSession(t *testing.T) {
	stm := newTestSTM(t)

	sess, _ := stm.CreateChatSession()
	_, _ = stm.InsertMessage(sess.ID, "user", "test", false, false)
	_ = stm.UpdateChatSessionPreview(sess.ID)

	err := stm.ClearSession(sess.ID)
	if err != nil {
		t.Fatalf("ClearSession: %v", err)
	}

	got, _ := stm.GetChatSession(sess.ID)
	if got == nil {
		t.Fatal("session should still exist after clear")
	}
	if got.MessageCount != 0 {
		t.Fatalf("expected 0 messages after clear, got %d", got.MessageCount)
	}
	if got.Preview != "" {
		t.Fatalf("expected empty preview after clear, got %q", got.Preview)
	}
}

func TestRotateChatSessions(t *testing.T) {
	stm := newTestSTM(t)

	// Create MaxChatSessions + 1 sessions (including default)
	// Default already exists from EnsureDefaultSession
	for i := 0; i < MaxChatSessions; i++ {
		_, err := stm.CreateChatSession()
		if err != nil {
			t.Fatalf("CreateChatSession %d: %v", i, err)
		}
	}

	sessions, _ := stm.ListChatSessions()
	if len(sessions) > MaxChatSessions {
		t.Fatalf("expected at most %d sessions after rotation, got %d", MaxChatSessions, len(sessions))
	}
}

func TestRotateChatSessionsKeepsHistoryAheadOfBlankTabs(t *testing.T) {
	stm := newTestSTM(t)
	if _, err := stm.InsertMessage("default", "user", "keep this chat", false, false); err != nil {
		t.Fatal(err)
	}
	if _, err := stm.db.Exec(`UPDATE chat_sessions SET message_count=0, preview='', last_active_at='2025-01-01' WHERE id='default'`); err != nil {
		t.Fatal(err)
	}
	blank, err := stm.CreateChatSessionWithLimit(2)
	if err != nil {
		t.Fatal(err)
	}
	fresh, err := stm.CreateChatSessionWithLimit(2)
	if err != nil {
		t.Fatal(err)
	}
	for id, keep := range map[string]bool{"default": true, blank.ID: false, fresh.ID: true} {
		if got, err := stm.GetChatSession(id); err != nil || (got != nil) != keep {
			t.Errorf("session %q present = %t, want %t, err = %v", id, got != nil, keep, err)
		}
	}
	if msgs, err := stm.GetSessionMessages("default"); err != nil || len(msgs) != 1 {
		t.Fatalf("older messages = %d, %v", len(msgs), err)
	}
}

func TestRotateChatSessionsDefersActiveRun(t *testing.T) {
	stm := newTestSTM(t)
	_, release, err := stm.RegisterSessionRun(t.Context(), "default")
	if err != nil {
		t.Fatal(err)
	}
	_, err = stm.CreateChatSessionWithLimit(1)
	release()
	if err != nil {
		t.Fatal(err)
	}
	if got, err := stm.GetChatSession("default"); err != nil || got == nil {
		t.Fatalf("active chat was rotated: %v", err)
	}
	if err := stm.RotateChatSessionsWithLimit(1); err != nil {
		t.Fatal(err)
	}
	if got, err := stm.GetChatSession("default"); err != nil || got != nil {
		t.Fatalf("idle chat still present: %v", err)
	}
}

func TestRotateChatSessionsArchivesBeforeDelete(t *testing.T) {
	stm := newTestSTM(t)

	oldID := "old-session"
	newID := "new-session"
	_, err := stm.db.Exec(
		`INSERT INTO chat_sessions (id, preview, created_at, last_active_at, message_count) VALUES
		 (?, '', '2026-04-01 00:00:00', '2026-04-01 00:00:00', 1),
		 (?, '', '2026-04-02 00:00:00', '2026-04-02 00:00:00', 1)`,
		oldID, newID,
	)
	if err != nil {
		t.Fatalf("insert sessions: %v", err)
	}
	if _, err := stm.InsertMessage(oldID, "user", "archive me", false, false); err != nil {
		t.Fatalf("insert old message: %v", err)
	}
	if _, err := stm.InsertMessage(newID, "user", "keep me", false, false); err != nil {
		t.Fatalf("insert new message: %v", err)
	}

	if err := stm.RotateChatSessionsWithLimit(2); err != nil {
		t.Fatalf("RotateChatSessionsWithLimit: %v", err)
	}

	if got, _ := stm.GetChatSession(oldID); got != nil {
		t.Fatalf("old session still exists: %+v", got)
	}
	var archived int
	if err := stm.db.QueryRow(`SELECT COUNT(*) FROM archived_messages WHERE session_id = ? AND content = ?`, oldID, "archive me").Scan(&archived); err != nil {
		t.Fatalf("count archived: %v", err)
	}
	if archived != 1 {
		t.Fatalf("archived old messages = %d, want 1", archived)
	}
	msgs, err := stm.GetSessionMessages(newID)
	if err != nil {
		t.Fatalf("GetSessionMessages(new): %v", err)
	}
	if len(msgs) != 1 || msgs[0].Content != "keep me" {
		t.Fatalf("new session messages changed: %+v", msgs)
	}
}

func TestDeleteChatSessionPermanentlyDeletesArchive(t *testing.T) {
	stm := newTestSTM(t)

	sess, _ := stm.CreateChatSession()
	_, _ = stm.InsertMessage(sess.ID, "user", "remember this", false, false)
	_, _ = stm.InsertMessage(sess.ID, "assistant", "also this", false, false)

	if err := stm.DeleteChatSession(sess.ID); err != nil {
		t.Fatalf("DeleteChatSession: %v", err)
	}
	var archived int
	if err := stm.db.QueryRow(`SELECT COUNT(*) FROM archived_messages WHERE session_id = ?`, sess.ID).Scan(&archived); err != nil {
		t.Fatalf("count archived: %v", err)
	}
	if archived != 0 {
		t.Fatalf("archived messages = %d, want 0", archived)
	}
}

func TestGetSessionMessages(t *testing.T) {
	stm := newTestSTM(t)

	sess, _ := stm.CreateChatSession()
	_, _ = stm.InsertMessage(sess.ID, "user", "hello", false, false)
	_, _ = stm.InsertMessage(sess.ID, "assistant", "hi there", false, false)
	_, _ = stm.InsertMessage(sess.ID, "system", "internal note", false, true) // internal

	msgs, err := stm.GetSessionMessages(sess.ID)
	if err != nil {
		t.Fatalf("GetSessionMessages: %v", err)
	}
	if len(msgs) != 2 {
		t.Fatalf("expected 2 visible messages (internal filtered by SQL), got %d", len(msgs))
	}
	if msgs[0].Role != "user" || msgs[0].Content != "hello" {
		t.Fatalf("unexpected first message: %+v", msgs[0])
	}
	if msgs[0].Timestamp == "" {
		t.Fatal("expected first message timestamp to be returned")
	}
	if _, err := time.Parse(time.RFC3339, msgs[0].Timestamp); err != nil {
		t.Fatalf("first message timestamp is not RFC3339: %q: %v", msgs[0].Timestamp, err)
	}
	if msgs[1].Role != "assistant" || msgs[1].Content != "hi there" {
		t.Fatalf("unexpected second message: %+v", msgs[1])
	}
	if msgs[1].Timestamp == "" {
		t.Fatal("expected second message timestamp to be returned")
	}
}

func TestPromptHistoryDistinguishesQuotedDiagnostics(t *testing.T) {
	stm := newTestSTM(t)
	h := NewEphemeralHistoryManager()
	const report = "filesystem.read_file: error_code: io_error"
	for _, row := range []struct {
		role, text string
		internal   bool
	}{
		{"user", "Read A", false},
		{"tool", "private output", true},
		{"assistant", report, false},
		{"user", "Read B", false},
		{"assistant", "private draft", true},
		{"assistant", report, false},
		{"user", "Thanks", false},
		{"assistant", "Welcome", false},
		{"user", "What did the previous reply report?", false},
		{"assistant", MissingToolResultNotice + report, false},
	} {
		id, err := stm.InsertMessage("default", row.role, row.text, false, row.internal)
		if err != nil {
			t.Fatal(err)
		}
		if err := h.Add(row.role, row.text, id, false, row.internal); err != nil {
			t.Fatal(err)
		}
	}
	visible, err := stm.GetSessionMessages("default")
	if err != nil || len(visible) != 8 || visible[3].Content != report {
		t.Fatal("reading the prompt must preserve visible history", err)
	}
	got, err := stm.GetSessionMessagesForPrompt("default")
	if err != nil || len(got) != 8 || got[1].Content != report || got[5].Content != "Welcome" {
		t.Fatal("unexpected prompt transcript", err)
	}
	if !strings.HasPrefix(got[3].Content, "[No tool result recorded") || !strings.HasSuffix(got[3].Content, report) {
		t.Fatalf("unsupported report %q", got[3].Content)
	}
	messages := h.GetForLLM()
	if len(messages) != 9 || messages[1].Content != report || messages[4].Content != got[3].Content || h.GetAll()[5].Content != report {
		t.Error("in-memory history must flag the same report on a copy")
	}
	for _, echoed := range []string{got[7].Content, messages[8].Content, h.GetForSummary()[9].Content} {
		if echoed != MissingToolResultNotice+report {
			t.Errorf("duplicated notice on a reply that already included it: %q", echoed)
		}
	}
}

func TestGetSessionMessagesForBridgeIncludesInternal(t *testing.T) {
	stm := newTestSTM(t)

	sess, _ := stm.CreateChatSession()
	_, _ = stm.InsertMessage(sess.ID, "user", "hello", false, false)
	_, _ = stm.InsertMessage(sess.ID, "tool", `{"status":"ok"}`, false, true)

	visible, err := stm.GetSessionMessages(sess.ID)
	if err != nil {
		t.Fatalf("GetSessionMessages: %v", err)
	}
	if len(visible) != 1 {
		t.Fatalf("visible messages = %d, want 1", len(visible))
	}

	bridge, err := stm.GetSessionMessagesForBridge(sess.ID)
	if err != nil {
		t.Fatalf("GetSessionMessagesForBridge: %v", err)
	}
	if len(bridge) != 2 {
		t.Fatalf("bridge messages = %d, want 2", len(bridge))
	}
	if bridge[0].ID <= 0 || bridge[1].ID <= 0 {
		t.Fatalf("expected SQLite IDs on bridge messages, got %#v", bridge)
	}
	if bridge[1].Role != "tool" || !bridge[1].IsInternal {
		t.Fatalf("expected internal tool message last, got %#v", bridge[1])
	}
}

func TestGetSessionMessagesHidesHeartbeatMessages(t *testing.T) {
	stm := newTestSTM(t)

	_, _ = stm.InsertMessage("heartbeat", "user", "[SYSTEM HEARTBEAT] Automated wake-up check at 01:40.", false, false)
	_, _ = stm.InsertMessage("heartbeat", "assistant", "All is well.", false, false)
	_, _ = stm.InsertMessage("default", "user", "[SYSTEM HEARTBEAT] Automated wake-up check at 01:40.", false, false)

	hbMsgs, err := stm.GetSessionMessages("heartbeat")
	if err != nil {
		t.Fatalf("GetSessionMessages heartbeat: %v", err)
	}
	if len(hbMsgs) != 0 {
		t.Fatalf("expected heartbeat session messages hidden, got %d", len(hbMsgs))
	}

	defaultMsgs, err := stm.GetSessionMessages("default")
	if err != nil {
		t.Fatalf("GetSessionMessages default: %v", err)
	}
	if len(defaultMsgs) != 0 {
		t.Fatalf("expected leaked heartbeat prompt hidden from default session, got %d", len(defaultMsgs))
	}
}

func TestGetSessionMessagesHidesSpaceAgentBridgePrompts(t *testing.T) {
	stm := newTestSTM(t)
	_, _ = stm.InsertMessage("default", "user", "normal chat", false, false)
	_, _ = stm.InsertMessage("default", "user", "Space Agent sent this bridge question to AuraGo.\n\nQuestion:\ninternal routing task", false, false)
	_, _ = stm.InsertMessage("space-agent-bridge", "user", "isolated bridge task", false, false)

	defaultMsgs, err := stm.GetSessionMessages("default")
	if err != nil {
		t.Fatalf("GetSessionMessages(default): %v", err)
	}
	if len(defaultMsgs) != 1 || defaultMsgs[0].Content != "normal chat" {
		t.Fatalf("default visible messages = %#v, want only normal chat", defaultMsgs)
	}

	bridgeMsgs, err := stm.GetSessionMessages("space-agent-bridge")
	if err != nil {
		t.Fatalf("GetSessionMessages(space-agent-bridge): %v", err)
	}
	if len(bridgeMsgs) != 0 {
		t.Fatalf("bridge visible messages = %#v, want none", bridgeMsgs)
	}
}

func TestEnsureDefaultSession(t *testing.T) {
	stm := newTestSTM(t)

	// Should already have default from init
	sess, err := stm.GetChatSession("default")
	if err != nil {
		t.Fatalf("GetChatSession default: %v", err)
	}
	if sess == nil {
		t.Fatal("expected default session to exist")
	}

	// Calling again should be idempotent
	err = stm.EnsureDefaultSession()
	if err != nil {
		t.Fatalf("EnsureDefaultSession idempotent: %v", err)
	}
}

func TestCountInternalToolResultMessages(t *testing.T) {
	stm := newTestSTM(t)

	sess, _ := stm.CreateChatSession()
	_, _ = stm.InsertMessage(sess.ID, "assistant", `{"action":"web_scraper"}`, false, true)
	_, _ = stm.InsertMessage(sess.ID, "tool", `{"status":"success"}`, false, true)
	_, _ = stm.InsertMessage(sess.ID, "user", `Tool Output: {"status":"success"}`, false, true)
	_, _ = stm.InsertMessage(sess.ID, "user", "visible user text", false, false)

	count, err := stm.CountInternalToolResultMessages(sess.ID)
	if err != nil {
		t.Fatalf("CountInternalToolResultMessages: %v", err)
	}
	if count != 2 {
		t.Fatalf("expected 2 internal tool result messages, got %d", count)
	}
}
