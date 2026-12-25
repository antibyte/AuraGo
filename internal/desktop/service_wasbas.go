package desktop

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

const (
	wasBasRuntime    = "wasbas@1"
	wasBasEntry      = "program.json"
	WasBasDataDir    = "WasBasData"
	WasBasMaxPackage = 96 << 20
)

var (
	wasBasID          = regexp.MustCompile("^wbapp-[0-9a-f]{32}$")
	ErrWasBasConflict = errors.New("desktop app already exists or changed")
)

// IsWasBasDataRoot accepts only the private state directory of a desktop app.
func IsWasBasDataRoot(root string) bool {
	id, ok := strings.CutPrefix(root, WasBasDataDir+"/")
	return ok && wasBasID.MatchString(id)
}

// WasBasInstallation keeps the optional launcher thumbnail with the revision
// it belongs to. IconPNG holds a base64-encoded PNG, never a file path.
type WasBasInstallation struct {
	ID, Revision, IconPNG string
}

// WasBasTarget identifies a previous installation by its displayed name. A new
// installation receives an unrelated ID even if an old app was uninstalled.
func (s *Service) WasBasTarget(ctx context.Context, name string) (WasBasInstallation, error) {
	if err := s.ensureReady(ctx); err != nil {
		return WasBasInstallation{}, err
	}
	for _, app := range BuiltinApps() {
		if strings.EqualFold(name, app.Name) {
			return WasBasInstallation{}, ErrWasBasConflict
		}
	}
	apps, err := s.listApps(ctx)
	if err != nil {
		return WasBasInstallation{}, err
	}
	for _, app := range apps {
		if !strings.EqualFold(name, app.Name) {
			continue
		}
		if app.Runtime != wasBasRuntime || !wasBasID.MatchString(app.ID) || app.Integrity == nil || app.Entry != wasBasEntry || app.Integrity.Hashes[wasBasEntry] == "" {
			return WasBasInstallation{}, ErrWasBasConflict
		}
		return WasBasInstallation{ID: app.ID, Revision: app.Integrity.Hashes[wasBasEntry], IconPNG: app.Metadata["wasbas_icon_png"]}, nil
	}
	return WasBasInstallation{}, nil
}

// InstallWasBasApp accepts a compiler-built package from the WasBas handler.
func (s *Service) InstallWasBasApp(ctx context.Context, name string, target WasBasInstallation, program []byte) (string, error) {
	id := target.ID
	if id == "" {
		var key [16]byte
		if _, err := rand.Read(key[:]); err != nil {
			return "", err
		}
		id = "wbapp-" + hex.EncodeToString(key[:])
	}
	if !wasBasID.MatchString(id) || len(program) > WasBasMaxPackage {
		return "", ErrWasBasConflict
	}
	// Give older shells a launcher fallback instead of inferring a JSON document from the entry.
	manifest := AppManifest{ID: id, Name: name, Icon: "run", Runtime: wasBasRuntime, Entry: wasBasEntry, Category: "installed"}
	if target.IconPNG != "" {
		manifest.Metadata = map[string]string{"wasbas_icon_png": target.IconPNG}
	}
	err := s.installApp(ctx, manifest, map[string]string{wasBasEntry: string(program)}, SourceUser, target.Revision)
	return id, err
}

// Called under desktopMutationMu before staging. Never replace a different
// application or discard files someone added to the package directory.
func (s *Service) prepareWasBasApp(ctx context.Context, source string, app AppManifest, revision, workspace, appDir string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if cfg := s.Config(); cfg.ReadOnly || !cfg.AllowGeneratedApps {
		return os.ErrPermission
	}
	current, err := s.WasBasTarget(ctx, app.Name)
	if err != nil {
		return err
	}
	if current.Revision != revision || (current.ID != "" && current.ID != app.ID) {
		return ErrWasBasConflict
	}
	if current.ID != "" {
		entries, err := os.ReadDir(appDir)
		if err != nil || len(entries) != 1 || entries[0].Name() != wasBasEntry {
			return ErrWasBasConflict
		}
		if _, err := s.ReadWasBasApp(ctx, current.ID); err != nil {
			return ErrWasBasConflict
		}
	} else if _, err := os.Lstat(appDir); !os.IsNotExist(err) {
		return ErrWasBasConflict
	}
	root, err := os.OpenRoot(workspace)
	if err != nil {
		return err
	}
	defer root.Close()
	// Keep mutable files, SQLite databases and SaveData outside the signed package.
	for _, rel := range []string{WasBasDataDir, WasBasDataDir + "/" + app.ID} {
		observed, err := s.observe(ctx, source, Mutation{Kind: MutationCreateDir, Path: rel})
		if err != nil {
			return err
		}
		err = root.Mkdir(rel, 0700)
		observed()
		if err != nil && !os.IsExist(err) {
			return err
		}
		if st, err := root.Lstat(rel); err != nil || !st.IsDir() {
			return fmt.Errorf("invalid WasBas data directory")
		}
	}
	return nil
}

// ReadWasBasApp authenticates the bytes returned here, including on a cached
// bootstrap. Mutable workspace files are never used as a path or a runtime.
func (s *Service) ReadWasBasApp(ctx context.Context, id string) ([]byte, error) {
	if err := s.ensureReady(ctx); err != nil {
		return nil, err
	}
	if !s.Config().AllowGeneratedApps || !wasBasID.MatchString(id) {
		return nil, os.ErrPermission
	}
	app, ok, err := s.findApp(ctx, id)
	if err != nil {
		return nil, err
	}
	if !ok || app.Runtime != wasBasRuntime || app.Entry != wasBasEntry || app.Integrity == nil ||
		len(app.Integrity.Hashes) != 1 || s.verifyDesktopSignature("app", id, app.Integrity) != "" {
		return nil, os.ErrPermission
	}
	path, err := s.resolveWorkspacePathNoSymlinks(filepath.Join("Apps", id, wasBasEntry), false)
	if err != nil {
		return nil, err
	}
	f, info, err := secureOpenWorkspaceRead(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	if !info.Mode().IsRegular() || info.Size() > WasBasMaxPackage {
		return nil, os.ErrInvalid
	}
	data, err := io.ReadAll(io.LimitReader(f, WasBasMaxPackage+1))
	if err != nil {
		return nil, err
	}
	if len(data) > WasBasMaxPackage || fmt.Sprintf("sha256:%x", sha256.Sum256(data)) != app.Integrity.Hashes[wasBasEntry] {
		return nil, os.ErrPermission
	}
	return data, nil
}
