package meshcore

import (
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

// The retention sweep is a write-heavy maintenance job. It must not run on
// every read of the conversation list, or a desktop poll blocks the single
// database connection for the length of a full sweep.
func TestMessengerRetentionSweepIsThrottledOnTheReadPath(t *testing.T) {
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

	old := time.Now().Add(-200 * 24 * time.Hour).Unix()

	// The first read sweeps, because no sweep has run yet.
	seedStaleChatRow(t, s, "conv-first", old)
	if _, err = m.Conversations(); err != nil {
		t.Fatal(err)
	}
	if staleChatRows(t, s) != 0 {
		t.Fatal("the first read did not run the retention sweep")
	}

	// The next read is throttled, so the stale row survives the sweep.
	seedStaleChatRow(t, s, "conv-second", old)
	if _, err = m.Conversations(); err != nil {
		t.Fatal(err)
	}
	if staleChatRows(t, s) != 1 {
		t.Fatal("the throttled read still ran the retention sweep")
	}

	// A forced sweep always runs.
	if err = s.pruneDue(cfg, true); err != nil {
		t.Fatal(err)
	}
	if staleChatRows(t, s) != 0 {
		t.Fatal("the forced retention sweep did not run")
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
