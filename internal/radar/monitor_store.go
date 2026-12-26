package radar

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"
)

// Scans are pruned independently. Only monitor deletion removes its events.
const monitorSchema = `
CREATE TABLE IF NOT EXISTS radar_monitors (
    id TEXT PRIMARY KEY, host_key TEXT UNIQUE NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS radar_events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
    monitor_id TEXT NOT NULL, body TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS radar_events_by_monitor ON radar_events(monitor_id,seq DESC);
CREATE TABLE IF NOT EXISTS radar_actions (
    event_id TEXT NOT NULL, target TEXT NOT NULL, state TEXT NOT NULL,
    run_id TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (event_id,target)
);
CREATE INDEX IF NOT EXISTS radar_actions_by_state ON radar_actions(state);
CREATE TABLE IF NOT EXISTS radar_flow_intervals (
    flow_id TEXT NOT NULL, node_id TEXT NOT NULL, at_ms INTEGER NOT NULL,
    PRIMARY KEY (flow_id,node_id)
);
`

// ReserveMonitorFlow shares a trigger's minimum interval across devices and restarts.
func (s *Store) ReserveMonitorFlow(flow, node string, now time.Time, interval time.Duration) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return false, sql.ErrConnDone
	}
	result, err := s.db.Exec(`INSERT INTO radar_flow_intervals(flow_id,node_id,at_ms) VALUES(?,?,?)
        ON CONFLICT(flow_id,node_id) DO UPDATE SET at_ms=excluded.at_ms WHERE at_ms<=?`,
		flow, node, now.UnixMilli(), now.Add(-interval).UnixMilli())
	if err != nil {
		return false, err
	}
	n, err := result.RowsAffected()
	return n == 1, err
}

func (s *Store) Monitors() ([]Monitor, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return nil, sql.ErrConnDone
	}
	rows, err := s.db.Query("SELECT body FROM radar_monitors ORDER BY rowid")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Monitor{}
	for rows.Next() {
		var body string
		if err := rows.Scan(&body); err != nil {
			return nil, err
		}
		var m Monitor
		if err := json.Unmarshal([]byte(body), &m); err != nil {
			return nil, fmt.Errorf("read monitor: %w", err)
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

// SaveMonitor commits the observation and its durable action intents together.
// Configuration updates increment Revision, invalidating stale probes.
func (s *Store) SaveMonitor(m Monitor, expected int64, event *MonitorEvent) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return sql.ErrConnDone
	}
	body, err := json.Marshal(m)
	if err != nil {
		return err
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var result sql.Result
	if expected == 0 {
		result, err = tx.Exec("INSERT INTO radar_monitors(id,host_key,revision,body) VALUES(?,?,?,?) ON CONFLICT DO NOTHING", m.ID, m.HostKey, m.Revision, string(body))
	} else {
		result, err = tx.Exec("UPDATE radar_monitors SET body=?,revision=? WHERE id=? AND revision=?", string(body), m.Revision, m.ID, expected)
	}
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil {
		return err
	} else if n != 1 {
		return ErrMonitorConflict
	}
	if event != nil {
		e := *event
		e.Actions = nil
		data, err := json.Marshal(e)
		if err != nil {
			return err
		}
		row, err := tx.Exec("INSERT INTO radar_events(id,monitor_id,body) VALUES(?,?,?)", e.ID, m.ID, string(data))
		if err != nil {
			return err
		}
		event.Seq, err = row.LastInsertId()
		if err != nil {
			return err
		}
		for _, act := range event.Actions {
			if _, err := tx.Exec("INSERT INTO radar_actions(event_id,target,state) VALUES(?,?,'pending')", event.ID, act.Target); err != nil {
				return err
			}
		}
	}
	return tx.Commit()
}

func (s *Store) DeleteMonitor(id string, rev int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return sql.ErrConnDone
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	res, err := tx.Exec("DELETE FROM radar_monitors WHERE id=? AND revision=?", id, rev)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil {
		return err
	} else if n == 0 {
		return ErrMonitorConflict
	}
	for _, q := range []string{"DELETE FROM radar_actions WHERE event_id IN (SELECT id FROM radar_events WHERE monitor_id=?)", "DELETE FROM radar_events WHERE monitor_id=?"} {
		if _, err = tx.Exec(q, id); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (s *Store) MonitorHistory(id string, before int64) ([]MonitorEvent, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return nil, sql.ErrConnDone
	}
	rows, err := s.db.Query(`SELECT e.seq,e.body,a.target,a.state,a.run_id,a.reason FROM
    (SELECT seq,id,body FROM radar_events WHERE monitor_id=? AND (?=0 OR seq<?) ORDER BY seq DESC LIMIT 25) e
    LEFT JOIN radar_actions a ON e.id=a.event_id ORDER BY e.seq DESC,a.rowid`, id, before, before)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []MonitorEvent{}
	for rows.Next() {
		var seq int64
		var body string
		var target, state, run, reason sql.NullString
		if err := rows.Scan(&seq, &body, &target, &state, &run, &reason); err != nil {
			return nil, err
		}
		if len(out) == 0 || out[len(out)-1].Seq != seq {
			var e MonitorEvent
			if err := json.Unmarshal([]byte(body), &e); err != nil {
				return nil, err
			}
			e.Seq = seq
			out = append(out, e)
		}
		if target.Valid {
			e := &out[len(out)-1]
			e.Actions = append(e.Actions, MonitorResult{Target: target.String, State: state.String, RunID: run.String, Reason: reason.String})
		}
	}
	return out, rows.Err()
}

// Interrupted dispatches may already have reached an external service. Never
// replay them. A recorded flow run remains reconcilable via its run ID.
func (s *Store) RecoverMonitorActions() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return sql.ErrConnDone
	}
	_, err := s.db.Exec("UPDATE radar_actions SET state='unknown',reason='restart' WHERE state='sending'")
	return err
}

// ClaimMonitorAction reserves an attempt before any external side effect.
func (s *Store) ClaimMonitorAction(targetAgent bool) (MonitorEvent, string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var e MonitorEvent
	if s.db == nil {
		return e, "", sql.ErrConnDone
	}
	var target, body string
	err := s.db.QueryRow(`SELECT e.body,a.target FROM radar_actions a JOIN radar_events e ON a.event_id=e.id
        WHERE a.state='pending' AND (a.target='agent')=? ORDER BY a.rowid LIMIT 1`, targetAgent).Scan(&body, &target)
	if errors.Is(err, sql.ErrNoRows) {
		return e, "", nil
	}
	if err != nil {
		return e, "", err
	}
	if err := json.Unmarshal([]byte(body), &e); err != nil {
		return e, "", err
	}
	_, err = s.db.Exec("UPDATE radar_actions SET state='sending' WHERE event_id=? AND target=? AND state='pending'", e.ID, target)
	return e, target, err
}

func (s *Store) CompleteMonitorAction(id string, act MonitorResult) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return sql.ErrConnDone
	}
	_, err := s.db.Exec("UPDATE radar_actions SET state=?,run_id=?,reason=? WHERE event_id=? AND target=?", act.State, act.RunID, act.Reason, id, act.Target)
	return err
}

// ActiveMonitorRuns pages through accepted starts until their final state
// is saved. EasyDrag can prune completed runs independently of Radar history.
func (s *Store) ActiveMonitorRuns(after int64) ([]MonitorEvent, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return nil, sql.ErrConnDone
	}
	rows, err := s.db.Query(`SELECT rowid,event_id,state,run_id FROM radar_actions
		WHERE target='flow' AND state IN ('queued','started') AND run_id<>'' AND rowid>?
		ORDER BY rowid LIMIT 32`, after)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var events []MonitorEvent
	for rows.Next() {
		var e MonitorEvent
		a := MonitorResult{Target: "flow"}
		if err := rows.Scan(&e.Seq, &e.ID, &a.State, &a.RunID); err != nil {
			return nil, err
		}
		e.Actions = []MonitorResult{a}
		events = append(events, e)
	}
	return events, rows.Err()
}
