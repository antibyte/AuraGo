package rtlsdr

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"sync/atomic"
	"testing"
	"time"
)

func persistedReceiver(t *testing.T, s *Service) State {
	t.Helper()
	var b []byte
	if err := s.db.QueryRow("SELECT data FROM receiver_state WHERE id=1").Scan(&b); err != nil {
		t.Fatal(err)
	}
	var state State
	if err := json.Unmarshal(b, &state); err != nil {
		t.Fatal(err)
	}
	return state
}

func TestRTLSDRMissedSlotRollbackAndRetry(t *testing.T) {
	base := time.Date(2026, 1, 1, 11, 0, 0, 0, time.UTC)
	var day atomic.Int32
	s := newTestService(t, &testReceiver{}, enabled, func(o *Options) {
		o.Now = func() time.Time { return base.AddDate(0, 0, int(day.Load())) }
	})
	_, err := s.SaveSchedule(Schedule{Name: "fixture", Tuning: DefaultTuning(), Start: base.Add(time.Hour), Repeat: "daily", Timezone: "UTC", Duration: 5, Enabled: true})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.db.Exec("PRAGMA query_only=ON"); err != nil {
		t.Fatal(err)
	}
	day.Store(1)
	s.tick()
	for _, state := range []State{s.Snapshot().State, persistedReceiver(t, s)} {
		if len(state.Recordings) != 0 || !state.Schedules[0].LastSlot.IsZero() {
			t.Fatal("failed save advanced missed slot")
		}
	}
	if _, err = s.db.Exec("PRAGMA query_only=OFF"); err != nil {
		t.Fatal(err)
	}
	s.tick()
	s.tick()
	saved := persistedReceiver(t, s)
	if len(saved.Recordings) != 1 || saved.Recordings[0].Status != "missed" || !saved.Recordings[0].Start.Equal(base.Add(time.Hour)) || saved.Schedules[0].LastSlot.IsZero() {
		t.Fatalf("missed slot was not durably recorded exactly once: %+v", saved)
	}
}

func TestRTLSDREmptyHistoryRetention(t *testing.T) {
	s := newTestService(t, &testReceiver{}, enabled, nil)
	s.mu.Lock()
	defer s.mu.Unlock()
	var keep []string
	for _, suffix := range []string{"", ".part", ".deleting"} {
		id := newID()
		if err := os.WriteFile(s.audioPath(id)+suffix, []byte("fLaC-audio"), 0600); err != nil {
			t.Fatal(err)
		}
		s.state.Recordings = append(s.state.Recordings, Recording{ID: id, Status: "failed"})
		keep = append(keep, id)
	}
	for _, r := range []Recording{{ID: newID(), Status: "partial", Bytes: 42}, {ID: newID(), Status: "failed", Segments: []Segment{{Text: "saved"}}}, {ID: newID(), Status: "preparing"}} {
		s.state.Recordings = append(s.state.Recordings, r)
		keep = append(keep, r.ID)
	}
	for i := 0; i < 505; i++ {
		s.state.Recordings = append(s.state.Recordings, Recording{ID: newID(), Name: fmt.Sprint(i), Status: []string{"missed", "failed"}[i%2], Agent: i%2 == 1})
	}
	if _, err := s.db.Exec("PRAGMA query_only=ON"); err != nil {
		t.Fatal(err)
	}
	if err := s.saveLocked(); err == nil || len(s.state.Recordings) != len(keep)+505 {
		t.Fatal("failed write pruned in-memory history")
	}
	if _, err := s.db.Exec("PRAGMA query_only=OFF"); err != nil {
		t.Fatal(err)
	}
	if err := s.saveLocked(); err != nil {
		t.Fatal(err)
	}
	for _, rows := range [][]Recording{s.state.Recordings, persistedReceiver(t, s).Recordings} {
		if len(rows) != len(keep)+500 || rows[len(keep)].Name != "5" || rows[len(rows)-1].Name != "504" {
			t.Fatalf("incorrect retention: %d rows", len(rows))
		}
		for i, id := range keep {
			if rows[i].ID != id {
				t.Fatal("lost protected recording")
			}
		}
	}
	if s.usedLocked() != 42 {
		t.Fatal("retention changed audio quota accounting")
	}
}

func TestRTLSDRTranscriptionSaveFailureAndRetry(t *testing.T) {
	for _, stage := range []string{"start", "segment", "terminal"} {
		t.Run(stage, func(t *testing.T) {
			notices := make(chan bool, 2)
			asr := &testASR{}
			s := newTestService(t, &testReceiver{}, enabled, func(o *Options) {
				o.NewTranscriber = func(context.Context) (Transcriber, error) { return asr, nil }
				o.Issue = func(stage string, healthy bool) {
					if stage == "transcription" {
						notices <- healthy
					}
				}
			})
			// Fail a single kind of write while permitting the recovery state to commit.
			condition := map[string]string{
				"start":    `instr(CAST(NEW.data AS TEXT), '"status":"transcribing"')>0`,
				"segment":  `instr(CAST(NEW.data AS TEXT), 'News at noon.')>0 AND instr(CAST(NEW.data AS TEXT), '"start_seconds":60')>0`,
				"terminal": `instr(CAST(OLD.data AS TEXT), '"status":"transcribing"')>0 AND instr(CAST(NEW.data AS TEXT), '"status":"complete"')>0 AND instr(CAST(NEW.data AS TEXT), 'sdr_asr_failed')=0`,
			}[stage]
			if _, err := s.db.Exec("CREATE TEMP TRIGGER fail_write BEFORE UPDATE ON receiver_state WHEN " + condition + " BEGIN SELECT RAISE(FAIL,'test write failure'); END;"); err != nil {
				t.Fatal(err)
			}
			r, err := s.Record(Recording{Tuning: DefaultTuning(), Duration: 121, Transcribe: true})
			if err != nil {
				t.Fatal(err)
			}
			wait := func() bool {
				t.Helper()
				select {
				case ok := <-notices:
					return ok
				case <-time.After(5 * time.Second):
					t.Fatal("no ASR notification")
					return false
				}
			}
			if wait() {
				t.Fatal("reported success after failed save")
			}
			saved := persistedReceiver(t, s).Recordings[0]
			if saved.ASRError != "sdr_asr_failed" || saved.Status != "complete" || saved.Bytes == 0 {
				t.Fatalf("missing retryable ASR state: %+v", saved)
			}
			if stage == "start" && asr.calls.Load() != 0 {
				t.Fatal("called provider after failed reservation")
			}
			if stage == "segment" && (len(saved.Segments) != 1 || asr.calls.Load() != 2) {
				t.Fatalf("did not stop at failed segment: %+v", saved)
			}
			if _, err = s.db.Exec("DROP TRIGGER fail_write"); err != nil {
				t.Fatal(err)
			}
			before := asr.calls.Load()
			if err = s.RetryTranscription(context.Background(), r.ID); err != nil {
				t.Fatal(err)
			}
			if !wait() {
				t.Fatal("retry failed")
			}
			after := persistedReceiver(t, s).Recordings[0]
			if asr.calls.Load()-before != int32(3-len(saved.Segments)) || len(after.Segments) != 3 || after.ASRError != "" || after.Segments[2].Start != 120 || after.Segments[2].End != 121 {
				t.Fatalf("wrong retry: %+v", after)
			}
		})
	}
}

func TestRTLSDRCaptureSaveFailureKeepsAudio(t *testing.T) {
	notices := make(chan bool, 1)
	s := newTestService(t, &testReceiver{}, enabled, func(o *Options) {
		o.Issue = func(stage string, healthy bool) {
			if stage == "capture" {
				notices <- healthy
			}
		}
	})
	if _, err := s.db.Exec(`CREATE TEMP TRIGGER fail_final BEFORE UPDATE ON receiver_state
		WHEN instr(CAST(NEW.data AS TEXT), '"status":"complete"')>0
		BEGIN SELECT RAISE(FAIL,'test write failure'); END;`); err != nil {
		t.Fatal(err)
	}
	r, err := s.Record(Recording{Tuning: DefaultTuning(), Duration: 5})
	if err != nil {
		t.Fatal(err)
	}
	select {
	case healthy := <-notices:
		if healthy {
			t.Fatal("capture signalled success on failed save")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("missing capture failure")
	}
	state := s.Snapshot()
	if state.Active != "" || state.UsedBytes == 0 || state.Recordings[0].Status != "partial" {
		t.Fatalf("lost audio: %+v", state)
	}
	f, err := s.Audio(r.ID)
	if err != nil {
		t.Fatal(err)
	}
	f.Close()
}
