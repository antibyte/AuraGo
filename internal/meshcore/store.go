package meshcore

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	_ "modernc.org/sqlite"
	"os"
	"path/filepath"
	"sync"
	"time"
)

type store struct {
	db   *sql.DB
	salt []byte

	pruneMu   sync.Mutex
	lastPrune time.Time
}

// pruneInterval throttles the retention sweep. The sweep runs several write
// transactions across the whole chat history and the security inbox, so it
// never runs on a request path; Manager.pruneLoop calls it in the background.
const pruneInterval = 5 * time.Minute

// pruneTick is how often the background loop asks whether the sweep is due.
// The store still throttles the sweep itself to pruneInterval, so this only
// bounds how long a due sweep waits.
var pruneTick = 30 * time.Second

// pruneDue runs the retention sweep at most once per pruneInterval. Callers
// that change the retention limits pass force to sweep immediately.
func (s *store) pruneDue(c Config, force bool) error {
	s.pruneMu.Lock()
	defer s.pruneMu.Unlock()
	if !force && !s.lastPrune.IsZero() && time.Since(s.lastPrune) < pruneInterval {
		return nil
	}
	if err := s.prune(c.withRetentionDefaults()); err != nil {
		return err
	}
	s.lastPrune = time.Now()
	return nil
}

func openStore(dir string) (*store, error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	path := filepath.Join(dir, "meshcore.db")
	_, statErr := os.Stat(path)
	if statErr != nil && !os.IsNotExist(statErr) {
		return nil, fmt.Errorf("inspect meshcore database: %w", statErr)
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	s := &store{db: db}
	ok := false
	defer func() {
		if !ok {
			db.Close()
		}
	}()
	_, err = db.Exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS meshcore_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meshcore_messages (id TEXT PRIMARY KEY, received INTEGER NOT NULL, state TEXT NOT NULL, data BLOB NOT NULL, binding TEXT NOT NULL DEFAULT '', agent_notified INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS meshcore_received ON meshcore_messages(received);
CREATE TABLE IF NOT EXISTS meshcore_executions (id TEXT PRIMARY KEY, expires INTEGER NOT NULL);
INSERT OR IGNORE INTO meshcore_meta(key,value) VALUES('version','1');`)
	if err != nil {
		return nil, fmt.Errorf("initialize meshcore store: %w", err)
	}
	var version string
	if err = db.QueryRow("SELECT value FROM meshcore_meta WHERE key='version'").Scan(&version); err != nil || (version != "1" && version != "2" && version != "3") {
		return nil, fmt.Errorf("unsupported meshcore schema")
	}
	var salt string
	err = db.QueryRow("SELECT value FROM meshcore_meta WHERE key='binding_salt'").Scan(&salt)
	if err == sql.ErrNoRows {
		b := make([]byte, 32)
		if _, err = rand.Read(b); err != nil {
			return nil, err
		}
		salt = hex.EncodeToString(b)
		_, err = db.Exec("INSERT INTO meshcore_meta(key,value) VALUES('binding_salt',?)", salt)
	}
	if err != nil {
		return nil, err
	}
	s.salt, err = hex.DecodeString(salt)
	if err != nil || len(s.salt) != 32 {
		return nil, fmt.Errorf("invalid binding salt")
	}
	if err = s.migrateMessenger(dir, version, statErr == nil); err != nil {
		return nil, err
	}
	_, err = db.Exec("UPDATE meshcore_messages SET state='outcome_unknown' WHERE state IN ('processing','sending'); UPDATE meshcore_messages SET state='received' WHERE state='pending'")
	if err != nil {
		return nil, err
	}
	if err = s.recoverChat(); err != nil {
		return nil, err
	}
	ok = true
	return s, nil
}
func (s *store) insert(m Message) (bool, error) {
	b, err := json.Marshal(m)
	if err != nil {
		return false, err
	}
	tx, err := s.db.Begin()
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	r, err := tx.Exec("INSERT OR IGNORE INTO meshcore_messages(id,received,state,data,binding) VALUES(?,?,?,?,?)", m.ID, m.ReceivedAt, m.State, b, m.Binding)
	if err != nil {
		return false, err
	}
	n, err := r.RowsAffected()
	if err != nil {
		return false, err
	}
	if n == 1 {
		if err = projectChat(tx, m); err != nil {
			return false, err
		}
	}
	return n == 1, tx.Commit()
}
func (s *store) save(m Message) error {
	b, err := json.Marshal(m)
	if err != nil {
		return err
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = tx.Exec("UPDATE meshcore_messages SET state=?,data=? WHERE id=?", m.State, b, m.ID); err != nil {
		return err
	}
	if err = projectChat(tx, m); err != nil {
		return err
	}
	return tx.Commit()
}
func (s *store) claim(id string) (bool, error) {
	r, err := s.db.Exec("UPDATE meshcore_messages SET state='processing' WHERE id=? AND state='pending'", id)
	if err != nil {
		return false, err
	}
	n, err := r.RowsAffected()
	return n == 1, err
}
func (s *store) list(limit, offset int) ([]Message, error) {
	if limit < 1 || limit > 100 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}
	rows, err := s.db.Query("SELECT data,state,binding FROM meshcore_messages ORDER BY received DESC,id DESC LIMIT ? OFFSET ?", limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []Message{}
	for rows.Next() {
		var b []byte
		var state, binding string
		if err := rows.Scan(&b, &state, &binding); err != nil {
			return nil, err
		}
		var m Message
		if err := json.Unmarshal(b, &m); err != nil {
			return nil, err
		}
		m.State = state
		m.Binding = binding
		if state == "outcome_unknown" {
			m.SendState = "outcome_unknown"
		}
		result = append(result, m)
	}
	return result, rows.Err()
}
func (s *store) get(id string) (Message, error) {
	var b []byte
	var m Message
	var state, binding string
	err := s.db.QueryRow("SELECT data,state,binding FROM meshcore_messages WHERE id=?", id).Scan(&b, &state, &binding)
	if err != nil {
		return m, err
	}
	err = json.Unmarshal(b, &m)
	m.State = state
	m.Binding = binding
	return m, err
}
func (s *store) prune(c Config) error {
	_, err := s.db.Exec("DELETE FROM meshcore_messages WHERE state NOT IN ('pending','processing','sending') AND received<?", time.Now().Add(-time.Duration(c.RetentionDays)*24*time.Hour).Unix())
	if err != nil {
		return err
	}
	_, err = s.db.Exec("DELETE FROM meshcore_messages WHERE id IN (SELECT id FROM meshcore_messages WHERE state NOT IN ('pending','processing','sending') ORDER BY received,id LIMIT MAX(0,(SELECT COUNT(*) FROM meshcore_messages)-?))", c.MaxMessages)
	if err != nil {
		return err
	}
	return s.pruneChat(c)
}

// Keep execution tombstones beyond the maximum configurable command age, even
// if inbox retention evicts the body. A full ledger blocks new automatic work.
func (s *store) reserveExecution(id string) (bool, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	if _, err = tx.Exec("DELETE FROM meshcore_executions WHERE expires<?", time.Now().Unix()); err != nil {
		return false, err
	}
	result, err := tx.Exec("INSERT OR IGNORE INTO meshcore_executions(id,expires) SELECT ?,? WHERE (SELECT COUNT(*) FROM meshcore_executions)<65536", id, time.Now().Add(48*time.Hour).Unix())
	if err != nil {
		return false, err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return false, err
	}
	if err = tx.Commit(); err != nil {
		return false, err
	}
	return n == 1, nil
}
