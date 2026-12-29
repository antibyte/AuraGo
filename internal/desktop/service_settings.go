package desktop

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"aurago/internal/retronet"
)

// SetSetting stores one validated desktop setting.
func (s *Service) SetSetting(ctx context.Context, key, value, source string) error {
	if err := s.ensureReady(ctx); err != nil {
		return err
	}
	if s.Config().ReadOnly {
		return fmt.Errorf("virtual desktop is read-only")
	}
	key = strings.TrimSpace(key)
	value = strings.TrimSpace(value)
	if err := rejectUnversionedWorkspaceSettings(map[string]string{key: value}); err != nil {
		return err
	}
	if err := validateDesktopSetting(key, value); err != nil {
		return err
	}
	if appearanceID.MatchString(value) {
		s.appearanceMu.RLock()
		defer s.appearanceMu.RUnlock()
	}
	if err := s.validateSettingReferences(ctx, map[string]string{key: value}); err != nil {
		return err
	}
	db := s.getDB()
	now := time.Now().UTC().Format(time.RFC3339Nano)
	if _, err := db.ExecContext(ctx, `INSERT INTO desktop_settings(key, value, updated_at)
		VALUES(?, ?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, key, value, now); err != nil {
		return fmt.Errorf("save desktop setting: %w", err)
	}
	_ = s.Audit(ctx, "set_setting", key, map[string]interface{}{"value": value}, source)
	s.InvalidateSettings()
	return nil
}

// compareAndSetSetting stores one validated desktop setting only while its
// stored value is still old; a never-saved setting matches its default. It
// reports false without writing when another writer changed the setting first.
func (s *Service) compareAndSetSetting(ctx context.Context, key, old, value, source string) (bool, error) {
	if err := s.ensureReady(ctx); err != nil {
		return false, err
	}
	if s.Config().ReadOnly {
		return false, fmt.Errorf("virtual desktop is read-only")
	}
	key = strings.TrimSpace(key)
	old = strings.TrimSpace(old)
	value = strings.TrimSpace(value)
	if err := rejectUnversionedWorkspaceSettings(map[string]string{key: value}); err != nil {
		return false, err
	}
	if err := validateDesktopSetting(key, value); err != nil {
		return false, err
	}
	if appearanceID.MatchString(value) {
		s.appearanceMu.RLock()
		defer s.appearanceMu.RUnlock()
	}
	if err := s.validateSettingReferences(ctx, map[string]string{key: value}); err != nil {
		return false, err
	}
	db := s.getDB()
	now := time.Now().UTC().Format(time.RFC3339Nano)
	result, err := db.ExecContext(ctx, `UPDATE desktop_settings SET value = ?, updated_at = ? WHERE key = ? AND value = ?`, value, now, key, old)
	if err != nil {
		return false, fmt.Errorf("save desktop setting: %w", err)
	}
	changed, err := result.RowsAffected()
	if err != nil {
		return false, fmt.Errorf("save desktop setting: %w", err)
	}
	if changed == 0 && old == DesktopSettingDefaults()[key] {
		// A setting without a row reads as its default: insert only while no row exists.
		result, err = db.ExecContext(ctx, `INSERT INTO desktop_settings(key, value, updated_at)
			VALUES(?, ?, ?)
			ON CONFLICT(key) DO NOTHING`, key, value, now)
		if err != nil {
			return false, fmt.Errorf("save desktop setting: %w", err)
		}
		if changed, err = result.RowsAffected(); err != nil {
			return false, fmt.Errorf("save desktop setting: %w", err)
		}
	}
	if changed == 0 {
		return false, nil
	}
	_ = s.Audit(ctx, "set_setting", key, map[string]interface{}{"value": value}, source)
	s.InvalidateSettings()
	return true, nil
}

// SetSettings stores multiple validated desktop settings atomically.
func (s *Service) SetSettings(ctx context.Context, values map[string]string, source string) error {
	if err := s.ensureReady(ctx); err != nil {
		return err
	}
	if s.Config().ReadOnly {
		return fmt.Errorf("virtual desktop is read-only")
	}
	if len(values) == 0 {
		return nil
	}
	normalized := make(map[string]string, len(values))
	for key, value := range values {
		key, value = strings.TrimSpace(key), strings.TrimSpace(value)
		if _, duplicate := normalized[key]; duplicate {
			return fmt.Errorf("duplicate desktop setting %s", key)
		}
		if err := validateDesktopSetting(key, value); err != nil {
			return err
		}
		normalized[key] = value
	}
	values = normalized
	if err := rejectUnversionedWorkspaceSettings(values); err != nil {
		return err
	}
	if appearanceID.MatchString(values["appearance.icon_theme"]) || appearanceID.MatchString(values["appearance.font"]) {
		s.appearanceMu.RLock()
		defer s.appearanceMu.RUnlock()
	}
	if err := s.validateSettingReferences(ctx, values); err != nil {
		return err
	}
	db := s.getDB()
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin desktop settings transaction: %w", err)
	}
	defer tx.Rollback()
	now := time.Now().UTC().Format(time.RFC3339Nano)
	stmt, err := tx.PrepareContext(ctx, `INSERT INTO desktop_settings(key, value, updated_at)
		VALUES(?, ?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
	if err != nil {
		return fmt.Errorf("prepare desktop settings update: %w", err)
	}
	defer stmt.Close()
	for key, value := range values {
		if _, err := stmt.ExecContext(ctx, strings.TrimSpace(key), strings.TrimSpace(value), now); err != nil {
			return fmt.Errorf("save desktop setting %s: %w", key, err)
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit desktop settings: %w", err)
	}
	_ = s.Audit(ctx, "set_settings", "desktop_settings", values, source)
	s.InvalidateSettings()
	return nil
}

func validateWallpaperBySpace(value string) error {
	if strings.TrimSpace(value) == "" {
		return nil
	}
	if len(value) > 4096 {
		return fmt.Errorf("invalid desktop setting value for appearance.wallpaper_by_space")
	}
	var parsed map[string]string
	if err := json.Unmarshal([]byte(value), &parsed); err != nil {
		return fmt.Errorf("invalid desktop setting value for appearance.wallpaper_by_space")
	}
	allowed := desktopWallpaperValueSet()
	for spaceID, wallpaper := range parsed {
		if _, ok := canonicalWorkspaceID(spaceID); !ok {
			return fmt.Errorf("invalid desktop setting value for appearance.wallpaper_by_space")
		}
		if _, ok := allowed[wallpaper]; !ok && !isCustomWorkspaceWallpaper(wallpaper) {
			return fmt.Errorf("invalid desktop setting value for appearance.wallpaper_by_space")
		}
	}
	return nil
}

func validateDesktopSetting(key, value string) error {
	if appearanceID.MatchString(value) && (key == "appearance.icon_theme" && strings.HasPrefix(value, "icons_") ||
		key == "appearance.font" && strings.HasPrefix(value, "font_")) {
		return nil
	}
	if key == workspaceWallpaperGlobal {
		if _, ok := desktopWallpaperValueSet()[value]; ok || isCustomWorkspaceWallpaper(value) {
			return nil
		}
		return fmt.Errorf("invalid desktop setting value for %s", key)
	}
	if key == "gallery.categories" {
		_, err := parseGalleryCategories(value)
		return err
	}
	for _, def := range DesktopSettingDefinitions() {
		if def.Key != key {
			continue
		}
		if len(def.Values) == 0 {
			return validateFreeformDesktopSetting(key, value)
		}
		for _, allowed := range def.Values {
			if value == allowed {
				return nil
			}
		}
		return fmt.Errorf("invalid desktop setting value for %s", key)
	}
	return fmt.Errorf("unsupported desktop setting %s", key)
}

func validateFreeformDesktopSetting(key, value string) error {
	switch key {
	case HASwitchboardSetting:
		_, err := ParseHASwitchboard(value)
		return err
	case "agent.provider":
		if len(value) > 128 {
			return fmt.Errorf("invalid desktop setting value for %s", key)
		}
		for _, r := range value {
			if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' || r == '.' || r == ':' || r == '/' {
				continue
			}
			return fmt.Errorf("invalid desktop setting value for %s", key)
		}
		return nil
	case "pet.active_id":
		if value == "" {
			return nil
		}
		if !petIDPattern.MatchString(value) {
			return fmt.Errorf("invalid desktop setting value for %s", key)
		}
		return nil
	case "pet.scale", "pet.position_x", "pet.position_y", "sound.volume":
		v, err := strconv.ParseFloat(strings.TrimSpace(value), 64)
		if err != nil {
			return fmt.Errorf("invalid desktop setting value for %s", key)
		}
		if key == "sound.volume" && (v < 0 || v > 1) {
			return fmt.Errorf("invalid desktop setting value for %s", key)
		}
		return nil
	case "phone_gadget.position_x", "phone_gadget.position_y":
		// Empty means "not placed yet"; the UI falls back to an automatic position.
		if strings.TrimSpace(value) == "" {
			return nil
		}
		if _, err := strconv.ParseFloat(strings.TrimSpace(value), 64); err != nil {
			return fmt.Errorf("invalid desktop setting value for %s", key)
		}
		return nil
	case "appearance.wallpaper_by_space":
		return validateWallpaperBySpace(value)
	case WorkspaceLayoutSettingKey:
		_, err := decodeWorkspaceLayout(value)
		return err
	case SerialProfilesSetting:
		return validateSerialProfiles(value)
	case retronet.EntriesSetting:
		return retronet.ValidateEntriesDocument(value)
	case "files.default_apps":
		_, err := parseDefaultAppAssociations(value)
		return err
	case "appearance.dock_pins", "session.windows":
		if len(value) > 65536 {
			return fmt.Errorf("invalid desktop setting value for %s", key)
		}
		if value == "" {
			return nil
		}
		var probe interface{}
		if err := json.Unmarshal([]byte(value), &probe); err != nil {
			return fmt.Errorf("invalid desktop setting value for %s", key)
		}
		return nil
	default:
		return fmt.Errorf("invalid desktop setting value for %s", key)
	}
}

func isCustomWorkspaceWallpaper(value string) bool {
	return strings.HasPrefix(value, "file:") && len(value) > len("file:")
}

func (s *Service) listSettings(ctx context.Context) (map[string]string, error) {
	db := s.getDB()
	rows, err := db.QueryContext(ctx, `SELECT key, value FROM desktop_settings ORDER BY key`)
	if err != nil {
		return nil, fmt.Errorf("list desktop settings: %w", err)
	}
	defer rows.Close()
	settings := DesktopSettingDefaults()
	for rows.Next() {
		var key, value string
		if err := rows.Scan(&key, &value); err != nil {
			return nil, fmt.Errorf("scan desktop setting: %w", err)
		}
		if err := validateDesktopSetting(key, value); err != nil {
			continue
		}
		settings[key] = value
	}
	return settings, rows.Err()
}
