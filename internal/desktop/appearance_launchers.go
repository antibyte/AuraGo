package desktop

import (
	"context"
	"fmt"
	"strings"
)

// A signed project owns its ID, directory, shortcuts and permissions. If it
// predates a launcher, move only the built-in ID. Remember it even if the user
// later removes the project, so pins and icon choices never change owners.
func (s *Service) resolveAppearanceAppIDsLocked(ctx context.Context) error {
	aliases := make(map[string]string)
	for _, id := range []string{"icons", "fonts"} {
		key := "builtin_id." + id
		var saved string
		var conflict bool
		if err := s.db.QueryRowContext(ctx, `SELECT
			COALESCE((SELECT value FROM desktop_meta WHERE key=?),''),
			EXISTS(SELECT 1 FROM desktop_apps WHERE id=?)`, key, id).Scan(&saved, &conflict); err != nil {
			return err
		}
		if !conflict && saved == "" {
			continue
		}
		base := "aurago-" + id
		candidate := saved
		if !desktopIDPattern.MatchString(candidate) || !strings.HasPrefix(candidate, base) {
			candidate = base
		}
		for suffix := 2; ; suffix++ {
			var used bool
			if err := s.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM desktop_apps WHERE id=?)`, candidate).Scan(&used); err != nil {
				return err
			}
			if !used {
				break
			}
			candidate = fmt.Sprintf("%s-%d", base, suffix)
		}
		if candidate != saved {
			if _, err := s.db.ExecContext(ctx, `INSERT INTO desktop_meta(key,value) VALUES(?,?)
				ON CONFLICT(key) DO UPDATE SET value=excluded.value`, key, candidate); err != nil {
				return err
			}
		}
		aliases[id] = candidate
	}
	s.appearanceAppIDs = aliases
	return nil
}
