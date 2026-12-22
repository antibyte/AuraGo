package desktop

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

// CodeStudioHistorySetting switches the local history of Code Studio on or off, for all
// workspaces of the server.
const CodeStudioHistorySetting = "code_studio.local_history"

// CodeStudioHistoryEnabled reports whether Code Studio keeps the versions of saved files.
// Every save asks, so it reads this one setting instead of the whole bootstrap payload.
func (s *Service) CodeStudioHistoryEnabled(ctx context.Context) (bool, error) {
	if err := s.ensureReady(ctx); err != nil {
		return false, err
	}
	var value string
	err := s.getDB().QueryRowContext(ctx, `SELECT value FROM desktop_settings WHERE key = ?`, CodeStudioHistorySetting).Scan(&value)
	if errors.Is(err, sql.ErrNoRows) {
		return DesktopSettingDefaults()[CodeStudioHistorySetting] == "true", nil
	}
	if err != nil {
		return false, fmt.Errorf("read the local history setting: %w", err)
	}
	return value == "true", nil
}
