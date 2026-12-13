package rtlsdr

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	_ "modernc.org/sqlite"
	"os"
	"path/filepath"
)

func openStore(directory string) (*sql.DB, State, error) {
	s := State{Version: 1, Tuning: DefaultTuning(), Favorites: []Station{}, Stations: []Station{}, Recordings: []Recording{}, Schedules: []Schedule{}}
	if err := os.MkdirAll(directory, 0700); err != nil {
		return nil, s, err
	}
	db, err := sql.Open("sqlite", filepath.Join(directory, "receiver.db"))
	if err != nil {
		return nil, s, err
	}
	db.SetMaxOpenConns(1)
	if _, err = db.Exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS receiver_state (id INTEGER PRIMARY KEY CHECK(id=1), data BLOB NOT NULL)`); err != nil {
		db.Close()
		return nil, s, err
	}
	var data []byte
	err = db.QueryRow("SELECT data FROM receiver_state WHERE id=1").Scan(&data)
	if err != nil && err != sql.ErrNoRows {
		db.Close()
		return nil, s, err
	}
	if len(data) > 0 {
		if err = json.Unmarshal(data, &s); err != nil || s.Version != 1 {
			db.Close()
			return nil, s, fmt.Errorf("unsupported receiver state")
		}
	}
	return db, s, nil
}

// Only evict empty failure notices. The ledger can lag a finalized file or
// a recoverable partial after a failed write, so Bytes alone is insufficient.
const emptyHistoryLimit = 500

func (s *Service) retainedRecordings() []Recording {
	rows := s.state.Recordings
	if len(rows) <= emptyHistoryLimit {
		return rows
	}
	var drop []int
	empty := 0
	for i := len(rows) - 1; i >= 0; i-- {
		r := &rows[i]
		if (r.Status != "missed" && r.Status != "failed") || r.Bytes != 0 || len(r.Segments) != 0 {
			continue
		}
		empty++
		if empty <= emptyHistoryLimit || !validID(r.ID) || r.ID == s.active || s.finishing[r.ID] || s.transcribing[r.ID] != nil {
			continue
		}
		if s.noRecordingFile(r.ID) {
			drop = append(drop, i)
		}
	}
	if len(drop) == 0 {
		return rows
	}
	// Preserve the original slice until SQLite accepts the new state.
	kept := make([]Recording, 0, len(rows)-len(drop))
	start := 0
	for i := len(drop) - 1; i >= 0; i-- {
		kept = append(kept, rows[start:drop[i]]...)
		start = drop[i] + 1
	}
	return append(kept, rows[start:]...)
}

func (s *Service) noRecordingFile(id string) bool {
	for _, suffix := range []string{"", ".part", ".deleting"} {
		if _, err := os.Lstat(s.audioPath(id) + suffix); !errors.Is(err, os.ErrNotExist) {
			return false
		}
	}
	return true
}

func (s *Service) saveLocked() error {
	next := s.state
	next.Recordings = s.retainedRecordings()
	data, err := json.Marshal(next)
	if err != nil {
		return err
	}
	_, err = s.db.Exec("INSERT INTO receiver_state(id,data) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data", data)
	if err == nil {
		s.state.Recordings = next.Recordings
	}
	return err
}

func copyState(state State) State {
	data, _ := json.Marshal(state)
	var result State
	_ = json.Unmarshal(data, &result)
	return result
}
