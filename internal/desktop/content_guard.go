package desktop

import (
	"context"
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

// ContentGuard keeps the content of some files from the callers with its context, for
// example from a model. Paths are in slash form, relative to the desktop.
type ContentGuard interface {
	// CheckRead refuses to hand out the content of a file.
	CheckRead(path string, content []byte) error
	// CheckReplace refuses to write over a file with this content.
	CheckReplace(path string, content []byte) error
	// CheckDelete refuses to delete a file or a folder. walk visits everything that would
	// be gone, first what is at path itself.
	CheckDelete(path string, walk func(visit func(DeletedFile) error) error) error
}

// DeletedFile is a file or folder that a deletion takes away. A visit returns fs.SkipDir to
// leave out what is in a folder and fs.SkipAll to end the walk.
type DeletedFile struct {
	Path   string
	Folder bool
	Size   int64
	Read   func(limit int64) ([]byte, error) // fails for a larger file
}

type contentGuardKey struct{}

// WithContentGuard returns a context whose reads and writes of single files ask guard.
// Like the MutationObserver it travels with the context, because the same service works for
// the person at the desktop, whom it must not restrict.
func WithContentGuard(ctx context.Context, guard ContentGuard) context.Context {
	return context.WithValue(ctx, contentGuardKey{}, guard)
}

func contentGuardFrom(ctx context.Context) ContentGuard {
	guard, _ := ctx.Value(contentGuardKey{}).(ContentGuard)
	return guard
}

// CheckContent asks the guard of ctx about content that came to the caller on another way
// than through the service, for example out of an index.
func CheckContent(ctx context.Context, path string, content []byte) error {
	if guard := contentGuardFrom(ctx); guard != nil {
		return guard.CheckRead(path, content)
	}
	return nil
}

// guardRead asks the guard of ctx before the content of a file is returned.
func (s *Service) guardRead(ctx context.Context, file string, content []byte) error {
	guard := contentGuardFrom(ctx)
	if guard == nil {
		return nil
	}
	return checkEveryName(s.relativePath(file), file, func(name string) error { return guard.CheckRead(name, content) })
}

const guardUnreadableBytes = 1 << 20

// guardUnreadable is guardRead for a file that ReadFile refuses for another reason. Its
// name is often what decides (.env has no known type), and then the guard has more to say.
func (s *Service) guardUnreadable(ctx context.Context, file string, reader io.Reader) error {
	if contentGuardFrom(ctx) == nil {
		return nil
	}
	content, err := io.ReadAll(io.LimitReader(reader, guardUnreadableBytes))
	if err != nil {
		return nil // the caller refuses the file anyway
	}
	return s.guardRead(ctx, file, content)
}

// guardReplace asks the guard of ctx before a file is written. The caller holds
// desktopMutationMu, so the file is still the same afterwards.
func (s *Service) guardReplace(ctx context.Context, file string, maxBytes int64) error {
	guard := contentGuardFrom(ctx)
	if guard == nil {
		return nil
	}
	state, err := s.fileWriteStateLocked(file, maxBytes)
	if err != nil || !state.Exists {
		return err
	}
	return checkEveryName(s.relativePath(file), file, func(name string) error { return guard.CheckReplace(name, state.Data) })
}

// guardDelete asks the guard of ctx before the item at place is deleted or replaced as a
// whole. name is its path for the guard. The caller holds desktopMutationMu.
func (s *Service) guardDelete(ctx context.Context, name, place string) error {
	guard := contentGuardFrom(ctx)
	if guard == nil {
		return nil
	}
	// Only the link itself is deleted, not what it leads to.
	if info, err := os.Lstat(place); errors.Is(err, fs.ErrNotExist) || err == nil && !info.IsDir() && !info.Mode().IsRegular() {
		return nil
	} else if err != nil {
		return err
	}
	return checkEveryName(name, place, func(name string) error {
		return guard.CheckDelete(name, func(visit func(DeletedFile) error) error {
			return filepath.WalkDir(place, func(path string, entry fs.DirEntry, err error) error {
				if ctx.Err() != nil {
					return ctx.Err()
				}
				if err != nil || !entry.IsDir() && !entry.Type().IsRegular() {
					return nil // what cannot be listed cannot be deleted either
				}
				file := DeletedFile{Path: name, Folder: entry.IsDir()}
				if path != place {
					file.Path += filepath.ToSlash(strings.TrimPrefix(path, place))
				}
				if info, err := entry.Info(); err == nil {
					file.Size = info.Size()
				}
				file.Read = func(limit int64) ([]byte, error) {
					content, _, err := secureReadWorkspaceFile(path, limit)
					return content, err
				}
				return visit(file)
			})
		})
	})
}

// checkEveryName calls check with the name the caller used and with the one on the disk:
// Windows also opens a file by a short name or with a dot at the end.
func checkEveryName(name, file string, check func(string) error) error {
	if err := check(name); err != nil {
		return err
	}
	real, err := filepath.EvalSymlinks(file)
	if err != nil {
		return err
	}
	onDisk := strings.Split(filepath.ToSlash(real), "/")
	onDisk = onDisk[max(0, len(onDisk)-strings.Count(name, "/")-1):]
	if onDisk := strings.Join(onDisk, "/"); onDisk != name {
		return check(onDisk)
	}
	return nil
}
