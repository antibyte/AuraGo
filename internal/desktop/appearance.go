package desktop

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/png"
	"regexp"
	"slices"
	"strings"

	"aurago/internal/fileutil"
)

const (
	IconPackLimit          = 80 << 20
	FontLimit              = 16 << 20
	AppIconLimit           = 1 << 20
	appearanceStorageLimit = 384 << 20
)

var (
	ErrAppearanceInvalid   = errors.New("invalid desktop appearance asset")
	ErrAppearanceLimit     = errors.New("desktop appearance limit reached")
	ErrAppearanceMissing   = errors.New("desktop appearance asset not installed")
	ErrAppearanceDownload  = errors.New("desktop appearance download failed")
	ErrAppearanceIntegrity = errors.New("desktop appearance integrity check failed")
	appearanceID           = regexp.MustCompile(`^(icons|font)_[0-9a-f]{32}$`)
	packIconItem           = regexp.MustCompile(`^[0-9]{1,6}\.(svg|png)$`)
	customIconItem         = regexp.MustCompile(`^user-[0-9a-f]{32}\.png$`)
)

// Only descriptors and explicit app choices travel with bootstrap. Full Linux
// indexes and image/font bytes stay in the registry until the desktop needs them.
type AppearanceLibrary struct {
	Packs    []AppearancePack  `json:"packs,omitempty"`
	AppIcons map[string]string `json:"app_icons,omitempty"`
}

type AppearancePack struct {
	ID       string   `json:"id"`
	Kind     string   `json:"kind"`
	Name     string   `json:"name"`
	Catalog  string   `json:"catalog,omitempty"`
	Bytes    int      `json:"bytes"`
	Count    int      `json:"count,omitempty"`
	Preview  string   `json:"preview,omitempty"`
	Theme    string   `json:"theme,omitempty"`
	Inherits []string `json:"inherits,omitempty"`
	Format   string   `json:"format,omitempty"`
}

func (s *Service) appearanceLibrary(ctx context.Context) (*AppearanceLibrary, error) {
	rows, err := s.getDB().QueryContext(ctx, `SELECT pack, item, data FROM desktop_appearance
        WHERE item IN ('info','override') ORDER BY pack`)
	if err != nil {
		return nil, fmt.Errorf("list desktop appearance: %w", err)
	}
	defer rows.Close()
	var lib AppearanceLibrary
	for rows.Next() {
		var id, item string
		var data []byte
		if err := rows.Scan(&id, &item, &data); err != nil {
			return nil, err
		}
		if item == "override" {
			if lib.AppIcons == nil {
				lib.AppIcons = make(map[string]string)
			}
			lib.AppIcons[strings.TrimPrefix(id, "app:")] = string(data)
			continue
		}
		var pack AppearancePack
		if json.Unmarshal(data, &pack) == nil && pack.ID == id && appearanceID.MatchString(id) {
			// Older local imports have no catalog tag. Their content ID is stable.
			if pack.Catalog == "" {
				for _, entry := range appearanceCatalog {
					if entry.packID() == id {
						pack.Catalog = entry.ID
						break
					}
				}
			}
			lib.Packs = append(lib.Packs, pack)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(lib.Packs) == 0 && len(lib.AppIcons) == 0 {
		return nil, nil
	}
	return &lib, nil
}

func (s *Service) validateSettingReferences(ctx context.Context, values map[string]string) error {
	for _, key := range []string{"appearance.icon_theme", "appearance.font"} {
		id := values[key]
		if !appearanceID.MatchString(id) {
			continue
		}
		var found bool
		if err := s.getDB().QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM desktop_appearance WHERE pack=? AND item='info')`, id).Scan(&found); err != nil {
			return err
		}
		if !found {
			return fmt.Errorf("%w: %s is not installed", ErrWorkspaceInvalid, key)
		}
	}
	return s.validateDefaultAppSetting(ctx, values)
}

// AppearanceAsset accepts only opaque identifiers. No request or archive path
// becomes a filesystem path or controls the response content type.
func (s *Service) AppearanceAsset(ctx context.Context, id, item string) ([]byte, string, error) {
	if err := s.ensureReady(ctx); err != nil {
		return nil, "", err
	}
	mediaType := ""
	switch {
	case strings.HasPrefix(id, "app:") && desktopIDPattern.MatchString(id[4:]) && customIconItem.MatchString(item):
		mediaType = "image/png"
	case appearanceID.MatchString(id) && strings.HasPrefix(id, "icons_"):
		if item == "index" {
			mediaType = "application/json"
		} else if packIconItem.MatchString(item) {
			mediaType = "image/png"
			if strings.HasSuffix(item, ".svg") {
				mediaType = "image/svg+xml"
			}
		}
	case appearanceID.MatchString(id) && strings.HasPrefix(id, "font_"):
		mediaType = map[string]string{"ttf": "font/ttf", "otf": "font/otf", "woff": "font/woff", "woff2": "font/woff2"}[item]
	}
	if mediaType == "" {
		return nil, "", ErrAppearanceMissing
	}
	var b []byte
	err := s.getDB().QueryRowContext(ctx, `SELECT data FROM desktop_appearance WHERE pack=? AND item=?`, id, item).Scan(&b)
	if errors.Is(err, sql.ErrNoRows) {
		err = ErrAppearanceMissing
	}
	return b, mediaType, err
}

func (s *Service) writeAppearance(ctx context.Context, action, id string, write func(*sql.Tx) error) error {
	if err := s.ensureReady(ctx); err != nil {
		return err
	}
	if s.Config().ReadOnly {
		return ErrWorkspaceReadOnly
	}
	tx, err := s.getDB().BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := write(tx); err != nil {
		return err
	}
	if s.Config().ReadOnly {
		return ErrWorkspaceReadOnly
	}
	if err := fileutil.PublishContext(ctx, tx.Commit); err != nil {
		return err
	}
	s.InvalidateSettings()
	_ = s.Audit(ctx, action, id, nil, SourceUser)
	return nil
}

// InstallAppearance accepts either a catalog id or a direct upload, never a URL.
func (s *Service) InstallAppearance(ctx context.Context, kind, name, catalog string, data []byte) (AppearancePack, error) {
	var pack AppearancePack
	if err := s.ensureReady(ctx); err != nil {
		return pack, err
	}
	if s.Config().ReadOnly {
		return pack, ErrWorkspaceReadOnly
	}
	var theme string
	if catalog != "" {
		entry, ok := appearanceCatalogItem(catalog)
		if !ok || len(data) != 0 {
			return pack, ErrAppearanceInvalid
		}
		var existing []byte
		err := s.getDB().QueryRowContext(ctx, `SELECT data FROM desktop_appearance WHERE pack=? AND item='info'`, entry.packID()).Scan(&existing)
		if err == nil {
			if err := json.Unmarshal(existing, &pack); err != nil {
				return AppearancePack{}, err
			}
			pack.Catalog = entry.ID
			return pack, nil
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return pack, err
		}
		data, err = entry.download(ctx)
		if err != nil {
			return pack, err
		}
		kind, name, theme = entry.Kind, entry.Name, entry.theme
	}
	if len(data) == 0 || (kind != "font" && kind != "icons") {
		return pack, ErrAppearanceInvalid
	}
	if len(data) > IconPackLimit || kind == "font" && len(data) > FontLimit {
		return pack, ErrAppearanceLimit
	}
	sum := sha256.Sum256(data)
	if catalog == "" {
		hash := fmt.Sprintf("%x", sum)
		for _, entry := range appearanceCatalog {
			if kind == entry.Kind && hash == entry.hash {
				catalog, name, theme = entry.ID, entry.Name, entry.theme
				break
			}
		}
	}
	pack = AppearancePack{ID: fmt.Sprintf("%s_%x", kind, sum[:16]), Kind: kind, Catalog: catalog}
	files := make(map[string][]byte)
	if kind == "icons" {
		if err := parseIconPack(ctx, data, theme, &pack, files); err != nil {
			return AppearancePack{}, err
		}
	} else {
		format, family, err := parseDesktopFont(data, name)
		if err != nil {
			return AppearancePack{}, err
		}
		pack.Format, pack.Name = format, family
		files[format] = data
	}
	if catalog != "" {
		pack.Name = name
	}
	for _, b := range files {
		pack.Bytes += len(b)
	}
	info, err := json.Marshal(pack)
	if err != nil {
		return AppearancePack{}, err
	}
	files["info"] = info
	err = s.writeAppearance(ctx, "install_appearance", pack.ID, func(tx *sql.Tx) error {
		var existing []byte
		err := tx.QueryRowContext(ctx, `SELECT data FROM desktop_appearance WHERE pack=? AND item='info'`, pack.ID).Scan(&existing)
		if err == nil {
			return json.Unmarshal(existing, &pack)
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		var used, count int
		if err := tx.QueryRowContext(ctx, `SELECT COALESCE(SUM(length(data)),0),count(*) FILTER(WHERE item='info') FROM desktop_appearance`).Scan(&used, &count); err != nil {
			return err
		}
		if count >= 128 || used+pack.Bytes+len(info) > appearanceStorageLimit {
			return ErrAppearanceLimit
		}
		stmt, err := tx.PrepareContext(ctx, `INSERT INTO desktop_appearance(pack,item,data) VALUES(?,?,?)`)
		if err != nil {
			return err
		}
		defer stmt.Close()
		for item, b := range files {
			if _, err := stmt.ExecContext(ctx, pack.ID, item, b); err != nil {
				return fmt.Errorf("install desktop appearance: %w", err)
			}
		}
		return nil
	})
	return pack, err
}

func (s *Service) RemoveAppearance(ctx context.Context, id string) error {
	if !appearanceID.MatchString(id) {
		return ErrAppearanceInvalid
	}
	s.appearanceMu.Lock()
	defer s.appearanceMu.Unlock()
	return s.writeAppearance(ctx, "remove_appearance", id, func(tx *sql.Tx) error {
		result, err := tx.ExecContext(ctx, `DELETE FROM desktop_appearance WHERE pack=?`, id)
		if err != nil {
			return err
		}
		if n, err := result.RowsAffected(); err != nil {
			return err
		} else if n == 0 {
			return ErrAppearanceMissing
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM desktop_appearance WHERE item='override' AND instr(CAST(data AS TEXT),?)=1`, id+":"); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `DELETE FROM desktop_settings WHERE key IN ('appearance.icon_theme','appearance.font') AND value=?`, id)
		return err
	})
}

func hasIconPixels(img image.Image) bool {
	bounds := img.Bounds()
	for y := bounds.Min.Y; y < bounds.Max.Y; y++ {
		for x := bounds.Min.X; x < bounds.Max.X; x++ {
			if _, _, _, a := img.At(x, y).RGBA(); a != 0 {
				return true
			}
		}
	}
	return false
}

func (s *Service) SetAppIcon(ctx context.Context, appID, icon string, image []byte) error {
	if err := s.ensureReady(ctx); err != nil {
		return err
	}
	if s.Config().ReadOnly {
		return ErrWorkspaceReadOnly
	}
	if !desktopIDPattern.MatchString(appID) {
		return ErrAppearanceInvalid
	}
	if image != nil {
		if icon != "" || len(image) > AppIconLimit {
			return ErrAppearanceInvalid
		}
		cfg, err := png.DecodeConfig(bytes.NewReader(image))
		if err != nil || cfg.Width > 512 || cfg.Height > 512 {
			return ErrAppearanceInvalid
		}
		decoded, err := png.Decode(bytes.NewReader(image))
		if err != nil || !hasIconPixels(decoded) {
			return ErrAppearanceInvalid
		}
		var normalized bytes.Buffer
		if err := png.Encode(&normalized, decoded); err != nil {
			return err
		}
		image = normalized.Bytes()
		sum := sha256.Sum256(image)
		icon = fmt.Sprintf("user-%x.png", sum[:16])
	} else if icon != "" {
		theme, key, ok := strings.Cut(icon, ":")
		if !ok || len(key) > 128 || validateDesktopSetting("appearance.icon_theme", theme) != nil {
			return ErrAppearanceInvalid
		}
		if appearanceID.MatchString(theme) {
			if !packIconItem.MatchString(key) {
				return ErrAppearanceInvalid
			}
		} else if !slices.Contains(desktopPreferredIconNames, key) {
			return ErrAppearanceInvalid
		}
	}
	// DeleteApp shares this lock. Do not leave an override after its app is removed.
	desktopMutationMu.Lock()
	defer desktopMutationMu.Unlock()
	if app, ok, err := s.findApp(ctx, appID); err != nil {
		return err
	} else if !ok || app.Internal {
		return ErrAppearanceInvalid
	}
	return s.writeAppearance(ctx, "set_app_icon", appID, func(tx *sql.Tx) error {
		pack := "app:" + appID
		if _, err := tx.ExecContext(ctx, `DELETE FROM desktop_appearance WHERE pack=?`, pack); err != nil {
			return err
		}
		if icon == "" {
			return nil
		}
		if theme, key, ok := strings.Cut(icon, ":"); ok && appearanceID.MatchString(theme) {
			var found bool
			if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM desktop_appearance WHERE pack=? AND item=?)`, theme, key).Scan(&found); err != nil {
				return err
			}
			if !found {
				return ErrAppearanceMissing
			}
		}
		if image != nil {
			var used int
			if err := tx.QueryRowContext(ctx, `SELECT COALESCE(SUM(length(data)),0) FROM desktop_appearance`).Scan(&used); err != nil {
				return err
			}
			if used+len(image)+len(icon) > appearanceStorageLimit {
				return ErrAppearanceLimit
			}
			if _, err := tx.ExecContext(ctx, `INSERT INTO desktop_appearance(pack,item,data) VALUES(?,?,?)`, pack, icon, image); err != nil {
				return err
			}
		}
		_, err := tx.ExecContext(ctx, `INSERT INTO desktop_appearance(pack,item,data) VALUES(?,'override',?)`, pack, []byte(icon))
		return err
	})
}
