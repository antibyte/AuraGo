package cydcreator

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"strconv"
	"strings"
)

// A layout save replaces one file, unlike a job or restore directory swap.
// cc_meta holds only the expected version and digest until the version and
// metadata have committed together. Callers hold the project lock or are
// recovering before any other service work starts.
const (
	layoutSavePrefix = "layout:"
	layoutSaveFence  = "layout_save"
)

func (s *Service) beginLayoutSave(ctx context.Context, row projectRow, data []byte) error {
	res, err := s.db.ExecContext(ctx, `INSERT INTO cc_meta(key,value)
		SELECT ?,? FROM cc_projects WHERE id=? AND version=?`,
		layoutSavePrefix+row.ID, strconv.FormatInt(row.Version, 10)+":"+sha256Hex(data), row.ID, row.Version)
	if err != nil {
		return fmt.Errorf("record pending layout: %w", err)
	}
	if n, err := res.RowsAffected(); err != nil || n != 1 {
		return fmt.Errorf("project version is no longer %d", row.Version)
	}
	return nil
}

func (s *Service) discardLayoutSave(ctx context.Context, id string) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM cc_meta WHERE key=?", layoutSavePrefix+id)
	return err
}

func (s *Service) commitLayoutSave(ctx context.Context, row projectRow, p Project) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	name, board, theme := layoutRowMeta(row, p)
	res, err := tx.ExecContext(ctx,
		`UPDATE cc_projects SET version=?, name=?, board=?, theme=?, updated_at=? WHERE id=? AND version=?`,
		row.Version+1, name, board, theme, formatTime(s.now()), row.ID, row.Version)
	if err != nil {
		return fmt.Errorf("update project version: %w", err)
	}
	if n, err := res.RowsAffected(); err != nil || n != 1 {
		return fmt.Errorf("project version is no longer %d", row.Version)
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM cc_meta WHERE key=?", layoutSavePrefix+row.ID); err != nil {
		return fmt.Errorf("clear pending layout: %w", err)
	}
	return tx.Commit()
}

func (s *Service) fenceLayoutSave(id string, err error) {
	s.setPublicationFence(id, layoutSaveFence)
	s.logger.Error("CYD Creator layout save needs recovery before editing can resume", "project_id", id, "error", err)
}

func (s *Service) recoverLayoutSaves(ctx context.Context) error {
	rows, err := s.db.QueryContext(ctx, "SELECT key,value FROM cc_meta WHERE key GLOB ?", layoutSavePrefix+"*")
	if err != nil {
		return err
	}
	defer rows.Close()
	pending := map[string]string{}
	for rows.Next() {
		var key, value string
		if err := rows.Scan(&key, &value); err != nil {
			return err
		}
		pending[strings.TrimPrefix(key, layoutSavePrefix)] = value
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for id, value := range pending {
		if err := s.recoverLayoutSave(ctx, id, value); err != nil {
			s.fenceLayoutSave(id, err)
		}
	}
	return nil
}

func (s *Service) recoverLayoutSave(ctx context.Context, id, value string) error {
	row, err := s.loadProjectRow(ctx, id)
	if err != nil {
		return err
	}
	version, digest, ok := strings.Cut(value, ":")
	if !ok || version != strconv.FormatInt(row.Version, 10) || len(digest) != 64 {
		return fmt.Errorf("unexpected pending layout record at version %d", row.Version)
	}
	root, err := s.openProjectRoot(row)
	if err != nil {
		return err
	}
	defer root.Close()
	data, err := rootReadFile(root, ProjectFile, MaxLayoutBytes)
	// A crash before the atomic rename left the previous file (possibly
	// missing or damaged) intact. Never overwrite it with an attempted save.
	if errors.Is(err, fs.ErrNotExist) || errors.Is(err, errFileTooLarge) || (err == nil && sha256Hex(data) != digest) {
		return s.discardLayoutSave(ctx, id)
	}
	if err != nil {
		return err
	}
	p, err := ParseProject(data)
	if err != nil {
		return err
	}
	if err := syncDirectory(root.Open, "."); err != nil {
		return err
	}
	if err := s.commitLayoutSave(ctx, row, p); err != nil {
		return err
	}
	s.Emit(id, EventProjectChanged, "", "", projectChange(row.Version+1, OriginUser, "layout"))
	return nil
}
