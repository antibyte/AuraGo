package desktop

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"time"
)

// App projects are apps that are written in their own folder Apps/<id>, for example with
// Code Studio. A manifest.json there describes the app. The desktop shows only files it has
// signed, so an app that was changed has to be published again.

const (
	appProjectManifest      = "manifest.json"
	appProjectManifestBytes = 64 << 10
	appProjectAttempts      = 3
)

// appProjectLimits bound what publishing reads: each file, the files of the page together
// and everything that has to be looked at to find them.
type appProjectLimits struct {
	fileBytes, bytes int64
	files, entries   int
}

var appProjectMax = appProjectLimits{fileBytes: 50 << 20, bytes: 100 << 20, files: 2000, entries: 20000}

var emptyFileHash, _, _ = hashFile(strings.NewReader(""), 0)

// ErrAppExists refuses an app whose ID or folder is taken.
var ErrAppExists = errors.New("the desktop already has an app or a folder with this ID")

// ErrAppPermissions refuses an app that asks for more than its user has agreed to.
var ErrAppPermissions = errors.New("the app asks for permissions that nobody has agreed to")

// ErrAppManifest refuses an app whose manifest is not the one that its user has seen.
var ErrAppManifest = errors.New("the manifest of the app has changed since the user has seen it")

// AppConsent is what a user has agreed to: the permissions, and with a Revision only the
// manifest that a review with this one has shown. The files of the page are signed as they
// are when the app is published.
type AppConsent struct {
	Permissions []string
	Revision    string
}

// errAppRegistered means that the desktop got another version of an app while its project was read.
var errAppRegistered = errors.New("the app was changed at the same time")

// AppProjectError says in one sentence what the author of an app has to correct. Reason names
// it for a page that has the sentence in the language of its user; Name, Count and Size are
// what the sentence needs, the size in KB for a manifest and in MB for everything else.
type AppProjectError struct {
	Reason, Name string
	Count, Size  int64
	Message      string
}

func (e *AppProjectError) Error() string { return e.Message }

// says adds the sentence in English.
func (e AppProjectError) says(format string, args ...any) error {
	e.Message = fmt.Sprintf(format, args...)
	return &e
}

// manifestError is what normalizeAppManifest finds wrong, with the reason for an AppProjectError.
type manifestError struct {
	reason, name string
	err          error
}

func (e *manifestError) Error() string { return e.err.Error() }
func (e *manifestError) Unwrap() error { return e.err }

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
		return AppProjectError{Reason: "id_invalid"}.says("An app ID has 2 to 64 lowercase letters, digits, hyphens or underscores.")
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

// Revision changes with everything that the manifest says. "" would fit no consent.
func (r AppProjectReview) Revision() string { return appManifestRevision(r.Manifest) }

func appManifestRevision(manifest AppManifest) string {
	data, err := json.Marshal(manifest)
	if err != nil {
		return ""
	}
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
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
	root, err := s.openAppProject(id)
	if err != nil {
		return AppProjectReview{}, err
	}
	defer root.Close()
	manifest, err := readAppManifest(root, id)
	if err != nil {
		return AppProjectReview{}, err
	}
	published, found, err := s.publishedApp(ctx, id)
	if err != nil {
		return AppProjectReview{}, err
	}
	return newAppProjectReview(manifest, published, found), nil
}

func newAppProjectReview(manifest, published AppManifest, found bool) AppProjectReview {
	return AppProjectReview{Manifest: manifest, Published: found, PublishedPermissions: published.Permissions}
}

func (s *Service) publishedApp(ctx context.Context, id string) (AppManifest, bool, error) {
	published, found, err := s.findApp(ctx, id)
	if err != nil {
		return AppManifest{}, false, fmt.Errorf("look for the published version of the app: %w", err)
	}
	return published, found, nil
}

// PublishAppProject signs the files in Apps/<id> as they are now and adds the app to the
// desktop or updates it. Only call it when the user asks for it: the signature stands for
// the consent to run this code. Programs can change the manifest at any time, so new
// permissions have to be among those that the user has agreed to.
func (s *Service) PublishAppProject(ctx context.Context, id string, agreed AppConsent, source string) (AppProjectReview, error) {
	if err := s.ensureReady(ctx); err != nil {
		return AppProjectReview{}, err
	}
	for range appProjectAttempts {
		if err := s.mayPublishApps(ctx); err != nil {
			return AppProjectReview{}, err
		}
		project, err := s.readAppProject(ctx, id, agreed)
		if err != nil {
			return AppProjectReview{}, err
		}
		review, err := s.registerAppProject(ctx, project, source)
		if !errors.Is(err, errAppRegistered) {
			return review, err
		}
	}
	return AppProjectReview{}, AppProjectError{Reason: "app_changed"}.says("The app was changed at the same time. Publish it again.")
}

func (s *Service) mayPublishApps(ctx context.Context) error {
	switch cfg := s.Config(); {
	case IsReadOnly(ctx):
		return ErrReadOnlyContext
	case cfg.ReadOnly:
		return errors.New("virtual desktop is read-only")
	case !cfg.AllowGeneratedApps:
		return errors.New("generated desktop apps are disabled")
	}
	return nil
}

// appProject is a project as it was read, and the version the desktop had at that time.
type appProject struct {
	manifest  AppManifest
	hashes    map[string]string
	published AppManifest
	found     bool
}

// readAppProject reads all that is signed later through one handle of the folder, so that
// nothing outside can take its place. The caller must not hold desktopMutationMu: programs in
// the workspace decide what there is to read.
func (s *Service) readAppProject(ctx context.Context, id string, agreed AppConsent) (appProject, error) {
	published, found, err := s.publishedApp(ctx, id) // before anything of the project
	if err != nil {
		return appProject{}, err
	}
	root, err := s.openAppProject(id)
	if err != nil {
		return appProject{}, err
	}
	defer root.Close()
	project := appProject{published: published, found: found}
	if project.manifest, err = readAppManifest(root, id); err != nil {
		return appProject{}, err
	}
	for _, permission := range newAppProjectReview(project.manifest, published, found).NewPermissions() {
		if !slices.Contains(agreed.Permissions, permission) {
			return appProject{}, ErrAppPermissions
		}
	}
	if agreed.Revision != "" && agreed.Revision != appManifestRevision(project.manifest) {
		return appProject{}, ErrAppManifest
	}
	limits := appProjectMax
	if configured := int64(s.Config().MaxFileSizeMB) << 20; configured > 0 {
		limits.fileBytes = configured
	}
	if project.hashes, err = hashAppPage(ctx, root, limits); err != nil {
		return appProject{}, err
	}
	if hash := project.hashes[project.manifest.Entry]; hash == "" || hash == emptyFileHash {
		return appProject{}, AppProjectError{Reason: "entry_missing", Name: project.manifest.Entry}.says("The entry %s of the app does not exist or is empty.", project.manifest.Entry)
	}
	return project, nil
}

// registerAppProject signs what was read and nothing else. The consent was compared with the
// version of that time, so another one since then means reading again.
func (s *Service) registerAppProject(ctx context.Context, project appProject, source string) (AppProjectReview, error) {
	desktopMutationMu.Lock()
	defer desktopMutationMu.Unlock()
	if err := s.mayPublishApps(ctx); err != nil {
		return AppProjectReview{}, err
	}
	manifest := project.manifest
	published, found, err := s.publishedApp(ctx, manifest.ID)
	if err != nil {
		return AppProjectReview{}, err
	}
	if found != project.found || !reflect.DeepEqual(published, project.published) {
		return AppProjectReview{}, errAppRegistered
	}
	signature, err := s.signDesktopIntegrity("app", manifest.ID, project.hashes)
	if err != nil {
		return AppProjectReview{}, fmt.Errorf("sign the app: %w", err)
	}
	manifest.Integrity = &IntegrityData{Hashes: project.hashes, Signature: &IntegritySignature{Algorithm: "ed25519", Value: signature}}
	tx, err := s.getDB().BeginTx(ctx, nil)
	if err != nil {
		return AppProjectReview{}, fmt.Errorf("begin desktop app publication: %w", err)
	}
	defer tx.Rollback()
	if err := registerApp(ctx, tx, &manifest, time.Now().UTC()); err != nil {
		return AppProjectReview{}, fmt.Errorf("save desktop app manifest: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return AppProjectReview{}, fmt.Errorf("commit desktop app manifest: %w", err)
	}
	_ = s.Audit(ctx, "publish_app", manifest.ID, manifest, source)
	s.InvalidateApps()
	return newAppProjectReview(manifest, published, found), nil
}

// openAppProject opens the folder Apps/<id> of the workspace. No link leads there.
func (s *Service) openAppProject(id string) (*os.Root, error) {
	if err := checkAppProjectID(id); err != nil {
		return nil, err
	}
	noFolder := func(err error) error {
		if errors.Is(err, fs.ErrNotExist) {
			return AppProjectError{Reason: "folder_missing", Name: id}.says("There is no folder Apps/%s on the desktop.", id)
		}
		return fmt.Errorf("open the folder of the app: %w", err)
	}
	if _, err := s.resolveWorkspacePathNoSymlinks("Apps/"+id, false); err != nil {
		return nil, noFolder(err)
	}
	workspace, err := os.OpenRoot(s.Config().WorkspaceDir)
	if err != nil {
		return nil, fmt.Errorf("open desktop root: %w", err)
	}
	defer workspace.Close()
	root, folder, err := openDesktopSearchDirectory(workspace, filepath.Join("Apps", id))
	if err != nil {
		return nil, noFolder(err)
	}
	_ = folder.Close()
	return root, nil
}

func readAppManifest(root *os.Root, id string) (AppManifest, error) {
	invalid := func(err error) (AppManifest, error) {
		wrong := AppProjectError{Reason: "manifest_json"}
		var found *manifestError
		if errors.As(err, &found) {
			wrong.Reason, wrong.Name = found.reason, found.name
		}
		return AppManifest{}, wrong.says("%s is not valid: %v.", appProjectManifest, err)
	}
	file, err := openInRoot(root, appProjectManifest, false)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return AppManifest{}, AppProjectError{Reason: "manifest_missing"}.says("The app needs a file %s.", appProjectManifest)
	case errors.Is(err, errNotRegularFile):
		return AppManifest{}, AppProjectError{Reason: "manifest_unusual"}.says("%s must be a normal file.", appProjectManifest)
	case err != nil:
		return AppManifest{}, fmt.Errorf("read the manifest of the app: %w", err)
	}
	defer file.Close()
	data, err := io.ReadAll(&fileLimitReader{file, appProjectManifestBytes})
	if errors.Is(err, errFileTooLarge) {
		return AppManifest{}, AppProjectError{Reason: "manifest_large", Size: appProjectManifestBytes >> 10}.says("%s is larger than %d KB.", appProjectManifest, appProjectManifestBytes>>10)
	}
	if err != nil {
		return AppManifest{}, fmt.Errorf("read the manifest of the app: %w", err)
	}
	var manifest AppManifest
	if err := json.Unmarshal(data, &manifest); err != nil {
		return invalid(err)
	}
	if manifest, err = normalizeAppManifest(manifest); err != nil {
		return invalid(err)
	}
	if manifest.ID != id {
		return AppManifest{}, AppProjectError{Reason: "id_differs", Name: id}.says("The id in %s must be the name of the folder, %s.", appProjectManifest, id)
	}
	if manifest.Runtime != AuraDesktopRuntime {
		return AppManifest{}, AppProjectError{Reason: "runtime_unknown", Name: AuraDesktopRuntime}.says("The runtime in %s must be %s.", appProjectManifest, AuraDesktopRuntime)
	}
	// An author decides only this. The other fields belong to AuraGo and its store: builtin,
	// for example, switches the check of the signature off.
	return AppManifest{ID: id, Name: manifest.Name, Version: manifest.Version, Icon: manifest.Icon,
		Entry: filepath.ToSlash(manifest.Entry), Runtime: manifest.Runtime, Description: manifest.Description,
		Category: manifest.Category, Permissions: manifest.Permissions, Requires: manifest.Requires}, nil
}

// hashAppPage returns the hashes of the files that the page of an app can use.
func hashAppPage(ctx context.Context, root *os.Root, limits appProjectLimits) (map[string]string, error) {
	page := appPage{root: root, limits: limits, left: limits.bytes, hashes: map[string]string{}}
	for folders := []string{"."}; len(folders) > 0; {
		inner, err := page.readFolder(ctx, folders[0])
		if err != nil {
			return nil, err
		}
		folders = append(folders[1:], inner...)
	}
	return page.hashes, nil
}

type appPage struct {
	root    *os.Root
	limits  appProjectLimits
	hashes  map[string]string
	left    int64 // bytes
	entries int
}

// readFolder hashes the files in one folder and returns the folders in it. It lists them in
// small parts, because a folder can have any number of entries.
func (p *appPage) readFolder(ctx context.Context, name string) ([]string, error) {
	folder, err := openInRoot(p.root, name, true)
	if err != nil {
		return nil, appReadError(name, err)
	}
	defer folder.Close()
	var folders []string
	for {
		entries, err := folder.ReadDir(256)
		if err == io.EOF {
			return folders, nil
		}
		if err != nil {
			return nil, appReadError(name, err)
		}
		if p.entries += len(entries); p.entries > p.limits.entries {
			return nil, AppProjectError{Reason: "folder_full", Count: int64(p.limits.entries)}.says("The folder of the app has more than %d entries. Move what does not belong to the app to another place.", p.limits.entries)
		}
		for _, entry := range entries {
			if err := ctx.Err(); err != nil {
				return nil, err
			}
			rel := path.Join(name, entry.Name())
			switch {
			case !isAppPagePath(rel):
			case entry.IsDir():
				folders = append(folders, rel)
			case entry.Type().IsRegular():
				if err := p.hash(ctx, rel); err != nil {
					return nil, appReadError(rel, err)
				}
			}
		}
	}
}

func (p *appPage) hash(ctx context.Context, rel string) error {
	tooMuch := AppProjectError{Reason: "app_large", Count: int64(p.limits.files), Size: p.limits.bytes >> 20}.says("The app has more than %d files or %d MB.", p.limits.files, p.limits.bytes>>20)
	if len(p.hashes) == p.limits.files {
		return tooMuch
	}
	file, err := openInRoot(p.root, rel, false)
	if err != nil {
		return err
	}
	defer file.Close()
	hash, size, err := hashFile(desktopContextReader{ctx, file}, min(p.limits.fileBytes, p.left))
	switch {
	case errors.Is(err, errFileTooLarge) && p.limits.fileBytes <= p.left:
		return AppProjectError{Reason: "file_large", Name: rel, Size: p.limits.fileBytes >> 20}.says("%s is larger than %d MB.", rel, p.limits.fileBytes>>20)
	case errors.Is(err, errFileTooLarge):
		return tooMuch
	case err != nil:
		return err
	}
	p.hashes[rel], p.left = hash, p.left-size
	return nil
}

// appReadError explains why a file or folder that was in the list could not be read.
func appReadError(rel string, err error) error {
	var project *AppProjectError
	switch {
	case errors.As(err, &project):
		return err
	case errors.Is(err, fs.ErrNotExist), errors.Is(err, errNotRegularFile), errors.Is(err, errFileChanged):
		if rel == "." {
			rel = "The folder of the app"
		}
		return AppProjectError{Reason: "app_changed"}.says("%s changed while it was read. Publish the app again.", rel)
	}
	return fmt.Errorf("read the files of the app: %w", err)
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
