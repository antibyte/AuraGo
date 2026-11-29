package meshcore

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"testing"
	"time"
)

// benchDataset builds a messenger store shaped like a busy node: a set of
// conversations, a chat history far larger than one screen, and the separate
// short-lived security inbox that the retention rules join against.
func benchDataset(tb testing.TB, conversations, perConversation, inbox int) (*Manager, []string) {
	tb.Helper()
	dir := tb.TempDir()
	s, err := openStore(dir)
	if err != nil {
		tb.Fatal(err)
	}
	m := &Manager{
		store: s,
		status: Status{
			State:       "connected",
			IdentityKey: hex.EncodeToString([]byte("meshcore-bench-node")),
			Contacts:    []Contact{},
			Channels:    []Channel{},
		},
		runs: map[string][]time.Time{},
	}
	cfg := Config{HistoryDays: 90, HistoryMessages: 10000, RetentionDays: 7, MaxMessages: 1000}
	m.mu.Lock()
	m.cfg = cfg
	m.mu.Unlock()

	ids := make([]string, conversations)
	base := time.Now().Add(-72 * time.Hour).Unix()
	tx, err := s.db.Begin()
	if err != nil {
		tb.Fatal(err)
	}
	for c := 0; c < conversations; c++ {
		id := benchKey(fmt.Sprintf("bench-conversation-%04d", c))
		ids[c] = id
		conv := Conversation{ID: id, IdentityKey: m.status.IdentityKey, Kind: "direct", Target: benchKey(fmt.Sprintf("peer-%04d", c)), Channel: -1, Name: fmt.Sprintf("Peer %04d", c), Type: 1}
		b, _ := json.Marshal(conv)
		if _, err = tx.Exec("INSERT INTO meshcore_conversations(id,data,favorite,muted,read_seq,cleared_seq) VALUES(?,?,?,?,?,?)", conv.ID, b, 0, 0, 0, 0); err != nil {
			tb.Fatal(err)
		}
		for i := 0; i < perConversation; i++ {
			outgoing := i%5 == 0
			msg := ChatMessage{
				ID:             benchKey(fmt.Sprintf("%s-msg-%06d", conv.ID, i)),
				ConversationID: conv.ID,
				Direction:      "incoming",
				Origin:         "radio",
				Text:           fmt.Sprintf("Message %d in conversation %d with a representative radio body length.", i, c),
				At:             base + int64(i*60),
				Review:         "safe",
				Parts:          []SendPart{},
			}
			if outgoing {
				msg.Direction = "outgoing"
				msg.Origin = "agent"
				msg.Review = ""
				msg.Parts = []SendPart{{Number: 1, State: "delivered"}, {Number: 2, State: "delivered"}}
			}
			mb, _ := json.Marshal(msg)
			if _, err = tx.Exec("INSERT INTO meshcore_chat(id,conversation,incoming,at,text,protected,data) VALUES(?,?,?,?,?,?,?)", msg.ID, conv.ID, 0, msg.At, msg.Text, 0, mb); err != nil {
				tb.Fatal(err)
			}
			for _, p := range msg.Parts {
				if _, err = tx.Exec("INSERT INTO meshcore_send_parts(message,number,identity,session,tag,created,state) VALUES(?,?,?,?,?,?,?)", msg.ID, p.Number, m.status.IdentityKey, "bench", 1, msg.At, p.State); err != nil {
					tb.Fatal(err)
				}
			}
		}
	}
	// The security inbox is bounded by MaxMessages but still sized like a real
	// node that has been running for a week.
	for i := 0; i < inbox; i++ {
		id := benchKey(fmt.Sprintf("inbox-%08d", i))
		raw, _ := json.Marshal(Message{ID: id, IdentityKey: m.status.IdentityKey, Direction: "incoming", Text: "inbox body", ReceivedAt: base + int64(i)})
		if _, err = tx.Exec("INSERT INTO meshcore_messages(id,received,state,data,binding,agent_notified) VALUES(?,?,?,?,?,?)", id, base+int64(i), "received", raw, "", 1); err != nil {
			tb.Fatal(err)
		}
	}
	if err = tx.Commit(); err != nil {
		tb.Fatal(err)
	}
	tb.Cleanup(func() { s.db.Close() })
	return m, ids
}

// benchKey returns a valid public-key shaped identifier.
func benchKey(seed string) string {
	sum := sha256.Sum256([]byte(seed))
	return hex.EncodeToString(sum[:])
}

func benchConfig() Config {
	return Config{HistoryDays: 90, HistoryMessages: 10000, RetentionDays: 7, MaxMessages: 1000}
}

// BenchmarkConversations measures the bootstrap read path: the conversation
// list every desktop poll requests.
func BenchmarkConversations(b *testing.B) {
	m, _ := benchDataset(b, 20, 500, 1000)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := m.Conversations(); err != nil {
			b.Fatal(err)
		}
	}
}

// BenchmarkConversationsSteadyState measures a bootstrap poll after the
// retention sweep has already run, which is the cost the desktop poll pays.
func BenchmarkConversationsSteadyState(b *testing.B) {
	m, _ := benchDataset(b, 20, 500, 1000)
	if _, err := m.Conversations(); err != nil {
		b.Fatal(err)
	}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := m.Conversations(); err != nil {
			b.Fatal(err)
		}
	}
}

// BenchmarkConversationsNoPrune isolates the conversation query from the
// retention sweep that currently runs on the same read path.
func BenchmarkConversationsNoPrune(b *testing.B) {
	m, _ := benchDataset(b, 20, 500, 1000)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := m.store.conversations(m.Status()); err != nil {
			b.Fatal(err)
		}
	}
}

// BenchmarkPrune measures the retention sweep on its own.
func BenchmarkPrune(b *testing.B) {
	m, _ := benchDataset(b, 20, 500, 1000)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if err := m.store.prune(benchConfig()); err != nil {
			b.Fatal(err)
		}
	}
}

// BenchmarkChatMessages measures one screen of chat history.
func BenchmarkChatMessages(b *testing.B) {
	m, ids := benchDataset(b, 20, 500, 1000)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := m.ChatMessages(ids[0], 0, ""); err != nil {
			b.Fatal(err)
		}
	}
}

// BenchmarkChatMessagesSearch measures a history search inside one conversation.
func BenchmarkChatMessagesSearch(b *testing.B) {
	m, ids := benchDataset(b, 20, 500, 1000)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := m.ChatMessages(ids[0], 0, "Message 42"); err != nil {
			b.Fatal(err)
		}
	}
}
