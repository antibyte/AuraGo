package desktop

import (
	"context"
	"io"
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
	return s.checkEveryName(file, func(name string) error { return guard.CheckRead(name, content) })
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
	return s.checkEveryName(file, func(name string) error { return guard.CheckReplace(name, state.Data) })
}

// checkEveryName calls check with the name the caller used and with the one on the disk:
// Windows also opens a file by a short name or with a dot at the end.
func (s *Service) checkEveryName(file string, check func(string) error) error {
	name := s.relativePath(file)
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
