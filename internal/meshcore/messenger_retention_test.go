package meshcore

import (
	"context"
	"encoding/json"
	"testing"
	"time"
)

// A stale chat row is the observable effect of the retention sweep.
func seedStaleChatRow(t *testing.T, s *store, conversationID string, at int64) {
	t.Helper()
	conv := Conversation{ID: conversationID, IdentityKey: "identity", Kind: "direct", Target: "target", Channel: -1, Name: "Peer"}
	b, err := json.Marshal(conv)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.db.Exec("INSERT OR REPLACE INTO meshcore_conversations(id,data,favorite,muted,read_seq,cleared_seq) VALUES(?,?,0,0,0,0)", conv.ID, b); err != nil {
		t.Fatal(err)
	}
	if _, err = s.db.Exec("INSERT INTO meshcore_chat(id,conversation,incoming,at,text,protected,data) VALUES(?,?,?,?,?,?,?)", "stale-"+conversationID, conv.ID, 0, at, "old body", 0, []byte(`{}`)); err != nil {
		t.Fatal(err)
	}
}

func staleChatRows(t *testing.T, s *store) int {
	t.Helper()
	var n int
	if err := s.db.QueryRow("SELECT COUNT(*) FROM meshcore_chat WHERE id LIKE 'stale-%'").Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// The retention sweep is a write-heavy maintenance job. It must never run on a
// read: every request shares the single database connection, so a sweep inside
// a poll stalled the desktop for its full duration.
func TestMessengerConversationsNeverRunTheRetentionSweep(t *testing.T) {
	s, err := openStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	m := &Manager{store: s, status: Status{State: "connected"}, runs: map[string][]time.Time{}}
	cfg := Config{HistoryDays: 90, HistoryMessages: 10000, RetentionDays: 7, MaxMessages: 1000}
	m.mu.Lock()
	m.cfg = cfg
	m.mu.Unlock()

	seedStaleChatRow(t, s, "conv-read", time.Now().Add(-200*24*time.Hour).Unix())
	for i := 0; i < 3; i++ {
		if _, err = m.Conversations(); err != nil {
			t.Fatal(err)
		}
	}
	if staleChatRows(t, s) != 1 {
		t.Fatal("reading the conversation list ran the retention sweep")
	}
	if !s.lastPrune.IsZero() {
		t.Fatal("a read claimed the retention sweep")
	}

	// A forced sweep always runs.
	if err = s.pruneDue(cfg, true); err != nil {
		t.Fatal(err)
	}
	if staleChatRows(t, s) != 0 {
		t.Fatal("the forced retention sweep did not run")
	}
}

// Retention keeps applying while no radio traffic arrives, so the manager owns
// the sweep instead of a receive batch.
func TestMessengerPruneLoopSweepsWithoutRadioTraffic(t *testing.T) {
	s, err := openStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	old := pruneTick
	pruneTick = 5 * time.Millisecond
	defer func() {
		pruneTick = old
		s.db.Close()
	}()

	ctx, cancel := context.WithCancel(context.Background())
	m := &Manager{store: s, root: ctx, status: Status{State: "connected"}, runs: map[string][]time.Time{}}
	m.cfg = Config{HistoryDays: 90, HistoryMessages: 10000, RetentionDays: 7, MaxMessages: 1000}
	seedStaleChatRow(t, s, "conv-loop", time.Now().Add(-200*24*time.Hour).Unix())
	done := make(chan struct{})
	go func() {
		defer close(done)
		m.pruneLoop(ctx)
	}()
	deadline := time.Now().Add(5 * time.Second)
	for staleChatRows(t, s) != 0 {
		if time.Now().After(deadline) {
			t.Fatal("the background retention loop did not sweep")
		}
		time.Sleep(5 * time.Millisecond)
	}
	cancel()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("the background retention loop did not stop")
	}
}

// One screen of history must carry every packet state, including the route
// and ACK metrics, and derive the overall send state from them.
func TestMessengerPacketStatesLoadInOneBatch(t *testing.T) {
	s, err := openStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()

	route := byte(2)
	ack := uint32(7)
	rows := []struct {
		id    string
		parts []SendPart
		state string
	}{
		{"msg-delivered", []SendPart{{Number: 1, State: "delivered"}, {Number: 2, State: "delivered"}}, "delivered"},
		{"msg-partial", []SendPart{{Number: 1, State: "delivered", Route: &route, ACKMillis: &ack}, {Number: 2, State: "sending"}}, "outcome_unknown"},
		{"msg-none", nil, ""},
	}
	for _, row := range rows {
		for _, part := range row.parts {
			if _, err = s.db.Exec("INSERT INTO meshcore_send_parts(message,number,identity,session,tag,created,state,route,ack_millis) VALUES(?,?,?,?,?,?,?,?,?)", row.id, part.Number, "identity", "session", 1, time.Now().Unix(), part.State, part.Route, part.ACKMillis); err != nil {
				t.Fatal(err)
			}
		}
	}

	msgs := make([]ChatMessage, 0, len(rows))
	for _, row := range rows {
		msgs = append(msgs, ChatMessage{ID: row.id})
	}
	if err = s.loadPartsBatch(msgs); err != nil {
		t.Fatal(err)
	}
	for i, row := range rows {
		got := msgs[i]
		if len(got.Parts) != len(row.parts) {
			t.Fatalf("%s: parts %v, want %v", row.id, got.Parts, row.parts)
		}
		for j := range row.parts {
			want := row.parts[j]
			if got.Parts[j].Number != want.Number || got.Parts[j].State != want.State {
				t.Fatalf("%s: part %v, want %v", row.id, got.Parts[j], want)
			}
			if (got.Parts[j].Route == nil) != (want.Route == nil) || (got.Parts[j].ACKMillis == nil) != (want.ACKMillis == nil) {
				t.Fatalf("%s: metrics %v, want %v", row.id, got.Parts[j], want)
			}
			if got.Parts[j].Route != nil && *got.Parts[j].Route != *want.Route {
				t.Fatalf("%s: route %v, want %v", row.id, *got.Parts[j].Route, *want.Route)
			}
			if got.Parts[j].ACKMillis != nil && *got.Parts[j].ACKMillis != *want.ACKMillis {
				t.Fatalf("%s: ack %v, want %v", row.id, *got.Parts[j].ACKMillis, *want.ACKMillis)
			}
		}
		if got.SendState != row.state {
			t.Fatalf("%s: send state %q, want %q", row.id, got.SendState, row.state)
		}
	}
}
