package desktoprestore

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path"
	"path/filepath"
	"time"

	"aurago/internal/desktopbackup"
	"aurago/internal/fileutil"
	"aurago/internal/restoreguard"
)

// SwapOptions tune Swap and Rollback.
type SwapOptions struct {
	Logger *slog.Logger
	// afterStep is a test hook that runs after every rename and folder
	// creation; an error stops the run like a crash.
	afterStep func() error
}

// errStopped is returned by the test hook to stop a run like a crash.
var errStopped = errors.New("stopped")

// mover renames inside one root.
type mover struct {
	ctx      context.Context
	root     string
	base     string // <id> folder below the root
	rt       *os.Root
	live     *liveTree
	step     func() error
	touched  map[string]bool // folders whose entries changed
	progress *progress
}

func openMover(ctx context.Context, root, id string, live *liveTree, opts SwapOptions, p *progress) (*mover, error) {
	rt, err := restoreRoot(root, id)
	if err != nil {
		return nil, err
	}
	step := opts.afterStep
	if step == nil {
		step = func() error { return nil }
	}
	return &mover{ctx: ctx, root: root, base: path.Join(desktopbackup.RestoreDirName, id), rt: rt, live: live,
		step: step, touched: map[string]bool{}, progress: p}, nil
}

func (m *mover) exists(name string) (bool, error) {
	_, err := m.rt.Lstat(name)
	if errors.Is(err, fs.ErrNotExist) {
		return false, nil
	}
	return err == nil, err
}

func (m *mover) rename(from, to string) error {
	if err := m.rt.MkdirAll(path.Dir(to), 0o755); err != nil {
		return err
	}
	if err := fileutil.RenameRootContext(m.ctx, m.rt, from, to); err != nil {
		return fmt.Errorf("move %s to %s below %s: %w", from, to, m.root, err)
	}
	m.touched[path.Dir(from)], m.touched[path.Dir(to)] = true, true
	m.progress.add(1)
	return m.step()
}

// checkParents refuses a destination that now lies behind a link or a mount.
func (m *mover) checkParents(rel string) error {
	for _, dir := range parentDirs(rel) {
		abs := filepath.Join(m.root, filepath.FromSlash(dir))
		info, err := os.Lstat(abs)
		if errors.Is(err, fs.ErrNotExist) {
			return nil
		}
		if err != nil {
			return err
		}
		reason, err := m.live.obstacle(m.root, abs, info)
		if err != nil {
			return err
		}
		if reason != "" || !info.IsDir() {
			return fmt.Errorf("destination %s: %s is no longer a plain folder", rel, abs)
		}
	}
	return nil
}

// setAside moves whatever occupies a destination that has to be free into the
// conflict folder, so that nothing is ever overwritten.
func (m *mover) setAside(rel string) error {
	target := path.Join(m.base, conflictDir, rel)
	for n := 2; ; n++ {
		taken, err := m.exists(target)
		if err != nil {
			return err
		}
		if !taken {
			return m.rename(rel, target)
		}
		target = fmt.Sprintf("%s.%d", path.Join(m.base, conflictDir, rel), n)
	}
}

// states returns what is on disk for an item.
func (m *mover) states(rel string) (live, newer, old bool, err error) {
	if live, err = m.exists(rel); err == nil {
		if newer, err = m.exists(path.Join(m.base, newDir, rel)); err == nil {
			old, err = m.exists(path.Join(m.base, oldDir, rel))
		}
	}
	return
}

// forward completes one item from whatever state a crash left behind.
func (m *mover) forward(it item) error {
	if err := m.checkParents(it.Dest); err != nil {
		return err
	}
	live, newer, old, err := m.states(it.Dest)
	if err != nil {
		return err
	}
	switch it.Kind {
	case kindDir:
		if live {
			return nil
		}
		if err := m.rt.Mkdir(it.Dest, 0o755); err != nil {
			return err
		}
		m.touched[path.Dir(it.Dest)] = true
		return m.step()
	case kindAside:
		if live && !old {
			return m.rename(it.Dest, path.Join(m.base, oldDir, it.Dest))
		}
		return nil
	}
	if !newer {
		return nil // done
	}
	if live {
		if old {
			err = m.setAside(it.Dest)
		} else {
			err = m.rename(it.Dest, path.Join(m.base, oldDir, it.Dest))
		}
		if err != nil {
			return err
		}
	}
	return m.rename(path.Join(m.base, newDir, it.Dest), it.Dest)
}

// backward undoes one item from whatever state it is in.
func (m *mover) backward(it item) error {
	if it.Kind == kindDir {
		// Only an empty folder: never a file that took its place.
		if info, err := m.rt.Lstat(it.Dest); err == nil && info.IsDir() && m.rt.Remove(it.Dest) == nil {
			return m.step()
		}
		return nil // gone already, or the user's content keeps it
	}
	if err := m.checkParents(it.Dest); err != nil {
		return err
	}
	live, newer, old, err := m.states(it.Dest)
	if err != nil {
		return err
	}
	// The live item is ours when its new copy is gone and it was moved in.
	ours := it.Kind != kindAside && live && !newer && (old || !it.HadOld)
	if ours {
		if err := m.rename(it.Dest, path.Join(m.base, newDir, it.Dest)); err != nil {
			return err
		}
		live = false
	}
	if !old {
		return nil
	}
	if live {
		if err := m.setAside(it.Dest); err != nil {
			return err
		}
	}
	return m.rename(path.Join(m.base, oldDir, it.Dest), it.Dest)
}

func (m *mover) sync() error {
	for dir := range m.touched {
		if err := syncDir(filepath.Join(m.root, filepath.FromSlash(dir))); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return err
		}
	}
	return nil
}

// Swap moves the prepared data into place by renaming. It resumes after a
// crash. The restore guard is written before anything is moved.
func Swap(ctx context.Context, r desktopbackup.Roots, id string, opts SwapOptions) error {
	journals, err := loadJournals(r, id)
	if err != nil {
		return err
	}
	for _, j := range journals {
		if j.Guard {
			if err := restoreguard.Write(j.root, id, time.Now().Add(ProtectFor)); err != nil {
				return err
			}
		}
	}
	live, p := newLiveTree(), newProgress(opts.Logger, "swap")
	for _, j := range journals {
		if err := swapRoot(ctx, j, id, live, opts, p); err != nil {
			return err
		}
	}
	return nil
}

func swapRoot(ctx context.Context, j *journal, id string, live *liveTree, opts SwapOptions, p *progress) error {
	m, err := openMover(ctx, j.root, id, live, opts, p)
	if err != nil {
		return err
	}
	defer m.rt.Close()
	for _, it := range j.items {
		if err := m.forward(it); err != nil {
			return err
		}
	}
	// Times of created folders, innermost first.
	for i := len(j.items) - 1; i >= 0; i-- {
		if it := j.items[i]; it.Kind == kindDir {
			_ = m.rt.Chmod(it.Dest, modes(j.OS, it.Mode, true))
			setTime(m.rt, it.Dest, it.MTime)
		}
	}
	// The moves must be durable before the caller forgets the pending restore.
	return m.sync()
}

// Rollback puts the previous files back and removes the prepared data and the
// guard it wrote. It resumes after a crash and is safe without a journal.
func Rollback(r desktopbackup.Roots, id string, opts SwapOptions) error {
	if err := checkID(id); err != nil {
		return err
	}
	live, p := newLiveTree(), newProgress(opts.Logger, "rollback")
	var errs []error
	for _, root := range distinctRoots(r) {
		if _, err := os.Lstat(restorePath(root, id)); errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err := rollbackRoot(root, id, live, opts, p); err != nil {
			errs = append(errs, fmt.Errorf("roll back %s: %w", root, err))
		}
	}
	return errors.Join(errs...)
}

func rollbackRoot(root, id string, live *liveTree, opts SwapOptions, p *progress) error {
	j, err := readJournal(root, id)
	if err != nil {
		return err
	}
	if j != nil {
		m, err := openMover(context.Background(), root, id, live, opts, p)
		if err != nil {
			return err
		}
		defer m.rt.Close()
		var errs []error
		for i := len(j.items) - 1; i >= 0; i-- {
			errs = append(errs, m.backward(j.items[i]))
			if errors.Is(errs[len(errs)-1], errStopped) {
				break
			}
		}
		if err := errors.Join(errs...); err != nil {
			return err
		}
		if j.Guard && !j.GuardBefore {
			if err := restoreguard.Remove(root); err != nil {
				return err
			}
		}
		if err := m.sync(); err != nil {
			return err
		}
		// The journal goes before new/: without it a rerun moves nothing.
		if err := os.Remove(filepath.Join(restorePath(root, id), journalName)); err != nil {
			return err
		}
		if err := syncDir(restorePath(root, id)); err != nil {
			return err
		}
	}
	return discard(root, id)
}
