package desktop

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"aurago/internal/fileutil"
)

// WithWorkspace runs fn on the workspace folder while no other desktop file change runs, so
// that fn can look at files and change them in one step. It is for undoing changes: guards
// that only know new content, such as those of the notes, do not apply.
func (s *Service) WithWorkspace(ctx context.Context, fn func(root *os.Root) error) error {
	if err := s.ensureReady(ctx); err != nil {
		return err
	}
	if IsReadOnly(ctx) {
		return ErrReadOnlyContext
	}
	if s.Config().ReadOnly {
		return errors.New("virtual desktop is read-only")
	}
	desktopMutationMu.Lock()
	defer desktopMutationMu.Unlock()
	defer s.invalidateBootstrapCache()
	defer s.invalidateListCache()
	root, err := os.OpenRoot(s.Config().WorkspaceDir)
	if err != nil {
		return fmt.Errorf("open desktop root: %w", err)
	}
	defer root.Close()
	return fn(root)
}

// WriteRootFile publishes a complete file with the given permission bits. Without replace
// it fails with fs.ErrExist if there is anything at the path.
func WriteRootFile(ctx context.Context, root *os.Root, rel string, content []byte, mode fs.FileMode, replace bool) error {
	rel = filepath.FromSlash(rel)
	if err := root.MkdirAll(filepath.Dir(rel), 0o700); err != nil {
		return err
	}
	temp := filepath.Join(filepath.Dir(rel), ".aurago-write-"+rand.Text())
	file, err := root.OpenFile(temp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	defer root.Remove(temp)
	_, err = file.Write(content)
	if err = errors.Join(err, file.Sync(), file.Close()); err != nil {
		return err
	}
	if err := root.Chmod(temp, mode.Perm()); err != nil {
		return err
	}
	if !replace {
		if err := root.Link(temp, rel); err == nil || errors.Is(err, fs.ErrExist) {
			return err
		}
		// Not every file system has hard links.
		if _, err := root.Lstat(rel); err == nil {
			return fs.ErrExist
		}
	}
	return fileutil.RenameRootContext(ctx, root, temp, rel)
}
