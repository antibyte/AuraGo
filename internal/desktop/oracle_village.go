package desktop

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"

	"aurago/internal/beyond/oracle"
)

const villageKey = "beyond.oracle.v1"

var ErrVillageConflict = errors.New("oracle: village changed")

// OracleVillage reads the last completed day. A brand new desktop can preview
// the inaugural race without creating any data on a GET.
func (s *Service) OracleVillage(ctx context.Context) (oracle.Village, error) {
	if err := s.ensureReady(ctx); err != nil {
		return oracle.Village{}, err
	}
	var raw string
	err := s.getDB().QueryRowContext(ctx, "SELECT value FROM desktop_meta WHERE key=?", villageKey).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return oracle.New(0), nil
	}
	if err != nil {
		return oracle.Village{}, fmt.Errorf("read village: %w", err)
	}
	var v oracle.Village
	if len(raw) > 128*1024 || json.Unmarshal([]byte(raw), &v) != nil || !v.Valid() {
		return oracle.Village{}, errors.New("invalid village save")
	}
	return v, nil
}

// SaveOracleVillage uses a single SQLite compare-and-swap. No long-running
// simulation or model call owns a database transaction.
func (s *Service) SaveOracleVillage(ctx context.Context, v oracle.Village) (oracle.Village, error) {
	if err := s.ensureReady(ctx); err != nil {
		return v, err
	}
	if s.Config().ReadOnly || !v.Valid() {
		return v, errors.New("village write refused")
	}
	revision := v.Revision
	v.Revision++
	raw, err := json.Marshal(v)
	if err != nil {
		return v, fmt.Errorf("encode village: %w", err)
	}
	var result sql.Result
	if revision == 0 {
		result, err = s.getDB().ExecContext(ctx, "INSERT INTO desktop_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO NOTHING", villageKey, string(raw))
	} else {
		result, err = s.getDB().ExecContext(ctx, "UPDATE desktop_meta SET value=? WHERE key=? AND json_extract(value,'$.revision')=?", string(raw), villageKey, revision)
	}
	if err != nil {
		return v, fmt.Errorf("save village: %w", err)
	}
	if n, err := result.RowsAffected(); err != nil || n != 1 {
		return v, ErrVillageConflict
	}
	return v, nil
}
