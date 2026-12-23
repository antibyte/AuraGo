package desktop

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// App projects are apps that are written in their own folder Apps/<id>, for example with
// Code Studio. A manifest.json there describes the app. The desktop shows only files it has
// signed, so an app that was changed has to be published again.

const (
	appProjectManifest = "manifest.json"
	appProjectFiles    = 2000
	appProjectBytes    = 100 << 20
)

// ErrAppExists refuses an app whose ID or folder is taken.
var ErrAppExists = errors.New("the desktop already has an app or a folder with this ID")

// ErrAppPermissions refuses an app that asks for more than its user has agreed to.
var ErrAppPermissions = errors.New("the app asks for permissions that nobody has agreed to")

// AppProjectError says in one sentence what the author of an app has to correct.
type AppProjectError struct{ Message string }

func (e *AppProjectError) Error() string { return e.Message }

func appProjectError(format string, args ...any) error {
	return &AppProjectError{Message: fmt.Sprintf(format, args...)}
}

// CheckNewAppProject returns ErrAppExists if a project cannot become the app id because
// there is an app or anything in the place of its folder.
func (s *Service) CheckNewAppProject(ctx context.Context, id string) error {
	if err := s.ensureReady(ctx); err != nil {
		return err
	}
	if err := checkAppProjectID(id); err != nil {
		return err
	}
	if _, registered, err := s.findApp(ctx, id); err != nil {
		return err
	} else if registered {
		return ErrAppExists
	}
	folder, err := s.resolveWorkspacePathNoSymlinks("Apps/"+id, true)
	if err != nil {
		return err
	}
	if _, err := os.Lstat(folder); err == nil {
		return ErrAppExists
	} else if !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("look for the folder of the app: %w", err)
	}
	return nil
}

func checkAppProjectID(id string) error {
	if !desktopIDPattern.MatchString(id) {
		return appProjectError("An app ID has 2 to 64 lowercase letters, digits, hyphens or underscores.")
	}
	// Built-in apps count even if they are switched off.
	builtin := slices.ContainsFunc(BuiltinApps(), func(app AppManifest) bool { return app.ID == id })
	if builtin || wasBasID.MatchString(id) {
		return ErrAppExists
	}
	return nil
}

// AppProjectReview compares an app project with the version that the desktop has.
type AppProjectReview struct {
	Manifest AppManifest // of the project
	// Published tells whether the desktop has a version, or had one before this publication,
	// and PublishedPermissions what that version may do.
	Published            bool
	PublishedPermissions []string
}

// NewPermissions are those that the published version does not have.
func (r AppProjectReview) NewPermissions() []string {
	added := []string{}
	for _, permission := range r.Manifest.Permissions {
		if !slices.Contains(r.PublishedPermissions, permission) {
			added = append(added, permission)
		}
	}
	return added
}

// ReviewAppProject says what publishing the project in Apps/<id> would change now.
func (s *Service) ReviewAppProject(ctx context.Context, id string) (AppProjectReview, error) {
	if err := s.ensureReady(ctx); err != nil {
		return AppProjectReview{}, err
	}
	manifest, _, err := s.readAppProject(id)
	if err != nil {
		return AppProjectReview{}, err
	}
	return s.reviewAppProject(ctx, manifest)
}

func (s *Service) reviewAppProject(ctx context.Context, manifest AppManifest) (AppProjectReview, error) {
	published, found, err := s.findApp(ctx, manifest.ID)
	if err != nil {
		return AppProjectReview{}, fmt.Errorf("look for the published version of the app: %w", err)
	}
	return AppProjectReview{Manifest: manifest, Published: found, PublishedPermissions: published.Permissions}, nil
}

// PublishAppProject signs the files in Apps/<id> as they are now and adds the app to the
// desktop or updates it. Only call it when the user asks for it: the signature stands for
// the consent to run this code. Programs can change the manifest at any time, so new
// permissions have to be among those that the user has agreed to.
func (s *Service) PublishAppProject(ctx context.Context, id string, agreed []string, source string) (AppProjectReview, error) {
	if err := s.ensureReady(ctx); err != nil {
		return AppProjectReview{}, err
	}
	switch cfg := s.Config(); {
	case IsReadOnly(ctx):
		return AppProjectReview{}, ErrReadOnlyContext
	case cfg.ReadOnly:
		return AppProjectReview{}, errors.New("virtual desktop is read-only")
	case !cfg.AllowGeneratedApps:
		return AppProjectReview{}, errors.New("generated desktop apps are disabled")
	}
	desktopMutationMu.Lock()
	defer desktopMutationMu.Unlock()
	manifest, folder, err := s.readAppProject(id)
	if err != nil {
		return AppProjectReview{}, err
	}
	review, err := s.reviewAppProject(ctx, manifest)
	if err != nil {
		return AppProjectReview{}, err
	}
	for _, permission := range review.NewPermissions() {
		if !slices.Contains(agreed, permission) {
			return AppProjectReview{}, ErrAppPermissions
		}
	}
	if err := s.signAppProject(&review.Manifest, folder); err != nil {
		return AppProjectReview{}, err
	}
	tx, err := s.getDB().BeginTx(ctx, nil)
	if err != nil {
		return AppProjectReview{}, fmt.Errorf("begin desktop app publication: %w", err)
	}
	defer tx.Rollback()
	if err := registerApp(ctx, tx, &review.Manifest, time.Now().UTC()); err != nil {
		return AppProjectReview{}, fmt.Errorf("save desktop app manifest: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return AppProjectReview{}, fmt.Errorf("commit desktop app manifest: %w", err)
	}
	_ = s.Audit(ctx, "publish_app", id, review.Manifest, source)
	s.InvalidateApps()
	return review, nil
}

// readAppProject returns the manifest in Apps/<id> and that folder.
func (s *Service) readAppProject(id string) (AppManifest, string, error) {
	if err := checkAppProjectID(id); err != nil {
		return AppManifest{}, "", err
	}
	folder, err := s.resolveWorkspacePathNoSymlinks("Apps/"+id, false)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return AppManifest{}, "", appProjectError("There is no folder Apps/%s on the desktop.", id)
		}
		return AppManifest{}, "", err
	}
	data, _, err := secureReadWorkspaceFile(filepath.Join(folder, appProjectManifest))
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return AppManifest{}, "", appProjectError("The app needs a file %s.", appProjectManifest)
		}
		return AppManifest{}, "", fmt.Errorf("read the manifest of the app: %w", err)
	}
	var manifest AppManifest
	if err := json.Unmarshal(data, &manifest); err != nil {
		return AppManifest{}, "", appProjectError("%s is not valid: %v.", appProjectManifest, err)
	}
	if manifest, err = normalizeAppManifest(manifest); err != nil {
		return AppManifest{}, "", appProjectError("%s is not valid: %v.", appProjectManifest, err)
	}
	if manifest.ID != id {
		return AppManifest{}, "", appProjectError("The id in %s must be the name of the folder, %s.", appProjectManifest, id)
	}
	if manifest.Runtime != AuraDesktopRuntime {
		return AppManifest{}, "", appProjectError("The runtime in %s must be %s.", appProjectManifest, AuraDesktopRuntime)
	}
	// An author decides only this. The other fields belong to AuraGo and its store: builtin,
	// for example, switches the check of the signature off.
	return AppManifest{ID: id, Name: manifest.Name, Version: manifest.Version, Icon: manifest.Icon,
		Entry: filepath.ToSlash(manifest.Entry), Runtime: manifest.Runtime, Description: manifest.Description,
		Category: manifest.Category, Permissions: manifest.Permissions, Requires: manifest.Requires}, folder, nil
}

func (s *Service) signAppProject(manifest *AppManifest, folder string) error {
	hashes, err := s.hashAppPage(folder)
	if err != nil {
		return err
	}
	if hash := hashes[manifest.Entry]; hash == "" || hash == appFileHash(nil) {
		return appProjectError("The entry %s of the app does not exist or is empty.", manifest.Entry)
	}
	signature, err := s.signDesktopIntegrity("app", manifest.ID, hashes)
	if err != nil {
		return fmt.Errorf("sign the app: %w", err)
	}
	manifest.Integrity = &IntegrityData{Hashes: hashes, Signature: &IntegritySignature{Algorithm: "ed25519", Value: signature}}
	return nil
}

// hashAppPage returns the hashes of the files that the page of an app can use.
func (s *Service) hashAppPage(folder string) (map[string]string, error) {
	fileLimit := int64(s.Config().MaxFileSizeMB) << 20
	if fileLimit <= 0 {
		fileLimit = 50 << 20
	}
	hashes, total := map[string]string{}, int64(0)
	err := filepath.WalkDir(folder, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return fmt.Errorf("read the files of the app: %w", err)
		}
		rel, err := filepath.Rel(folder, path)
		if err != nil {
			return err
		}
		rel = filepath.ToSlash(rel)
		switch {
		case rel == ".":
			return nil
		case !isAppPagePath(rel):
			if entry.IsDir() {
				return fs.SkipDir
			}
			return nil
		case !entry.Type().IsRegular():
			return nil
		}
		info, err := entry.Info()
		if err != nil {
			return fmt.Errorf("read the files of the app: %w", err)
		}
		if info.Size() > fileLimit {
			return appProjectError("%s is larger than %d MB.", rel, fileLimit>>20)
		}
		total += info.Size()
		if total > appProjectBytes || len(hashes) == appProjectFiles {
			return appProjectError("The app has more than %d files or %d MB.", appProjectFiles, appProjectBytes>>20)
		}
		data, _, err := secureReadWorkspaceFile(path)
		if err != nil {
			return fmt.Errorf("read the files of the app: %w", err)
		}
		hashes[rel] = appFileHash(data)
		return nil
	})
	return hashes, err
}

func appFileHash(data []byte) string {
	sum := sha256.Sum256(data)
	return "sha256:" + hex.EncodeToString(sum[:])
}

// isAppPagePath is false for what belongs to the project but not to the page. These files
// are not signed, so that they can change without another publication; the desktop does not
// serve them.
func isAppPagePath(rel string) bool {
	parts := strings.Split(rel, "/")
	for _, part := range parts {
		if strings.HasPrefix(part, ".") || part == "node_modules" {
			return false
		}
	}
	switch parts[0] {
	case "test", "tests", "Makefile", appProjectManifest, "package.json", "package-lock.json":
		return false
	}
	return !strings.EqualFold(filepath.Ext(rel), ".md")
}
