package desktop

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path"
	"path/filepath"
)

// MutationKind names a change of desktop files.
type MutationKind string

const (
	MutationWrite     MutationKind = "write"      // one file, created or replaced
	MutationCreateDir MutationKind = "create_dir" // a folder and its missing parents
	MutationLink      MutationKind = "link"       // a symbolic link
	MutationMove      MutationKind = "move"       // Path becomes NewPath, which can replace a file
	MutationCopy      MutationKind = "copy"       // Path stays, NewPath is created or replaced
	MutationDelete    MutationKind = "delete"     // a file or a folder with everything in it
	MutationReplace   MutationKind = "replace"    // a whole folder, for example of an app
)

// Mutation is one change of desktop files that is about to happen.
type Mutation struct {
	Kind    MutationKind
	Path    string // slash form, relative to the desktop
	NewPath string // where a move or copy leads
	// Media says that the paths lie in a media mount and not in the workspace folder. Root
	// is nil then.
	Media bool
	// Root is the workspace folder. It is closed when the change has ended.
	Root *os.Root
}

// MutationObserver learns about the changes of desktop files made with its context.
type MutationObserver interface {
	// BeginMutation is called directly before a change, when nothing can refuse it any more.
	// The returned function is called when the change has ended, also if it failed half way.
	// Both run under the lock of all desktop file changes, so they see exactly this change
	// and must not wait for anything but the disk.
	BeginMutation(ctx context.Context, m Mutation) (done func())
}

type (
	mutationObserverKey  struct{}
	readOnlyKey          struct{}
	requiredDirectoryKey struct{}
)

// ErrReadOnlyContext refuses a change by a caller that may only read.
var ErrReadOnlyContext = errors.New("this conversation may only read; it cannot change files, apps or settings")

// WithMutationObserver reports the desktop file changes made with the returned context to
// o. The context carries the observer, because an agent tool can use a desktop service of
// its own, and because changes by anyone else are none of its business.
func WithMutationObserver(ctx context.Context, o MutationObserver) context.Context {
	return context.WithValue(ctx, mutationObserverKey{}, o)
}

// WithRequiredDirectory binds a pending change to an existing workspace folder.
// Check under desktopMutationMu so moving the folder cannot recreate it on a late write.
func WithRequiredDirectory(ctx context.Context, dir string) context.Context {
	return context.WithValue(ctx, requiredDirectoryKey{}, dir)
}

func (s *Service) checkRequiredDirectory(ctx context.Context) error {
	dir, ok := ctx.Value(requiredDirectoryKey{}).(string)
	if !ok {
		return nil
	}
	path, err := s.resolveWorkspacePathNoSymlinks(dir, false)
	if err != nil {
		return err
	}
	info, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if !info.IsDir() {
		return os.ErrNotExist
	}
	return nil
}

// WithReadOnly returns a context that can change no desktop file.
func WithReadOnly(ctx context.Context) context.Context {
	return context.WithValue(ctx, readOnlyKey{}, true)
}

// IsReadOnly reports whether ctx comes from WithReadOnly.
func IsReadOnly(ctx context.Context) bool {
	readOnly, _ := ctx.Value(readOnlyKey{}).(bool)
	return readOnly
}

// observe announces a change by source that follows at once. The caller holds
// desktopMutationMu, has finished its checks, and calls the returned function when the
// change has ended.
func (s *Service) observe(ctx context.Context, source string, m Mutation) (func(), error) {
	if IsReadOnly(ctx) {
		return nil, ErrReadOnlyContext
	}
	if !m.Media {
		if err := s.checkRequiredDirectory(ctx); err != nil {
			return nil, err
		}
	}
	if err := s.guardGitFolder(ctx, source, m); err != nil {
		return nil, err
	}
	observer, _ := ctx.Value(mutationObserverKey{}).(MutationObserver)
	if observer == nil {
		return func() {}, nil
	}
	if !m.Media {
		workspace := s.Config().WorkspaceDir
		root, err := os.OpenRoot(workspace)
		if err != nil {
			return nil, fmt.Errorf("open desktop root: %w", err)
		}
		m.Root, m.Path = root, realRelativePath(workspace, m.Path)
		if m.NewPath != "" {
			m.NewPath = realRelativePath(workspace, m.NewPath)
		}
	}
	done := observer.BeginMutation(ctx, m)
	return func() {
		if done != nil {
			done()
		}
		if m.Root != nil {
			_ = m.Root.Close()
		}
	}, nil
}

// realRelativePath resolves links in the folders above a path, so that a file has one name
// for the observer however the caller got to it.
func realRelativePath(workspace, rel string) string {
	root, err := filepath.EvalSymlinks(workspace)
	if err != nil {
		return rel
	}
	parent, err := resolveSymlinkTargetPath(filepath.Join(workspace, filepath.FromSlash(path.Dir(rel))))
	if err != nil {
		return rel
	}
	real, err := filepath.Rel(root, parent)
	if err != nil || !filepath.IsLocal(real) {
		return rel
	}
	return path.Join(filepath.ToSlash(real), path.Base(rel))
}

// createParent creates the folder that a file is staged in before the change itself.
func (s *Service) createParent(ctx context.Context, source string, root *os.Root, dir string) (*os.Root, error) {
	desktopMutationMu.Lock()
	defer desktopMutationMu.Unlock()
	observed, err := s.observe(ctx, source, Mutation{Kind: MutationCreateDir, Path: filepath.ToSlash(dir)})
	if err != nil {
		return nil, err
	}
	defer observed()
	_, statErr := root.Lstat(dir)
	if err := root.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	if os.IsNotExist(statErr) {
		s.discardTrashRedo("", filepath.ToSlash(dir))
	}
	return root.OpenRoot(dir)
}
