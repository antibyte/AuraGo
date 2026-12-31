package desktoprestore

import (
	"archive/zip"
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path"
	"path/filepath"
	"slices"
	"sort"
	"time"

	"aurago/internal/desktopbackup"
	"aurago/internal/fileutil"
)

// spaceReserve stays free on every file system on top of the new data.
const spaceReserve = 64 << 20

// freeDiskBytes is replaced by tests.
var freeDiskBytes = fileutil.FreeDiskBytes

// NoSpaceError reports a file system that cannot take the new data.
type NoSpaceError struct {
	Dir        string
	Need, Free int64
}

func (e *NoSpaceError) Error() string {
	return fmt.Sprintf("Nicht genug freier Speicherplatz. Für die Desktop-Dateien werden in %s etwa %d MiB benötigt, frei sind %d MiB",
		e.Dir, (e.Need+1<<20-1)>>20, e.Free>>20)
}

// existing returns dir or its nearest parent that exists.
func existing(dir string) string {
	for {
		if _, err := os.Stat(dir); err == nil || filepath.Dir(dir) == dir {
			return dir
		}
		dir = filepath.Dir(dir)
	}
}

// volumeNeed is the new data of all roots that share one volume.
type volumeNeed struct {
	dir   string
	bytes int64
}

func byVolume(perRoot map[string]int64) map[string]volumeNeed {
	volumes := map[string]volumeNeed{}
	for root, bytes := range perRoot {
		if bytes > 0 {
			key := volumeKey(root)
			volumes[key] = volumeNeed{root, volumes[key].bytes + bytes}
		}
	}
	return volumes
}

// CheckSpace returns the first volume that cannot take the new data of all its
// roots, or nil. It is the preview's form of the check in Prepare; unknown free
// space passes. A nil free asks the file system.
func (c Changes) CheckSpace(free func(dir string) (int64, error)) *NoSpaceError {
	if free == nil {
		free = freeDiskBytes
	}
	for _, v := range byVolume(c.NeededBytes) {
		if n, err := free(existing(v.dir)); err == nil && n < v.bytes+spaceReserve {
			return &NoSpaceError{Dir: v.dir, Need: v.bytes + spaceReserve, Free: n}
		}
	}
	return nil
}

func checkSpace(plans []*rootPlan) error {
	perRoot := map[string]int64{}
	for _, plan := range plans {
		perRoot[plan.root] += plan.bytes
	}
	for _, v := range byVolume(perRoot) {
		free, err := freeDiskBytes(v.dir)
		if errors.Is(err, errors.ErrUnsupported) {
			continue
		}
		if err != nil {
			return fmt.Errorf("check free space: %w", err)
		}
		if free < v.bytes+spaceReserve {
			return &NoSpaceError{Dir: v.dir, Need: v.bytes + spaceReserve, Free: free}
		}
	}
	return nil
}

// progress logs at most every few seconds; the web UI is down during a restore.
type progress struct {
	log   *slog.Logger
	phase string
	last  time.Time
	done  int
}

func newProgress(log *slog.Logger, phase string) *progress {
	if log == nil {
		log = slog.Default()
	}
	return &progress{log: log, phase: phase, last: time.Now()}
}

func (p *progress) add(n int) {
	p.done += n
	if time.Since(p.last) >= progressEvery {
		p.last = time.Now()
		p.log.Info("[Restore] Desktop files", "phase", p.phase, "done", p.done)
	}
}

// Prepare extracts the new data next to the live files, verifies and syncs it
// and then writes the move journals. It changes nothing live and may be run
// again: a root with a journal is left as it is. pl may be nil when only data
// folders have to be protected.
func Prepare(ctx context.Context, pl *Payload, r desktopbackup.Roots, id string, opts Options) error {
	if err := checkID(id); err != nil {
		return err
	}
	p := newPlanner(r, opts.Keep)
	p.private = opts.Private
	for _, root := range p.roots {
		j, err := readJournal(root, id)
		if err != nil {
			return err
		}
		p.done[root] = j != nil
	}
	sourceOS := ""
	var entries []desktopbackup.Entry
	if pl != nil {
		sourceOS, entries = pl.os, pl.entries
	}
	classified := newProgress(opts.Logger, "compare")
	if err := p.classify(ctx, r, entries, classified.add); err != nil {
		return err
	}
	if err := p.protect(opts.Protect); err != nil {
		return err
	}
	// Entries without a configured root are reported with the first root.
	if len(p.nowhere.SkippedCounts) > 0 && len(p.roots) > 0 && !p.done[p.roots[0]] {
		p.plan(p.roots[0]).summary.add(p.nowhere)
	}
	p.addParents()
	var plans []*rootPlan
	for _, root := range p.roots {
		if plan := p.plans[root]; plan != nil && !p.done[root] {
			plans = append(plans, plan)
		}
	}
	if err := checkSpace(plans); err != nil {
		return err
	}
	extracted := newProgress(opts.Logger, "extract")
	for _, plan := range plans {
		if err := extractRoot(ctx, pl, plan, id, sourceOS, extracted.add); err != nil {
			return fmt.Errorf("extract desktop files into %s: %w", plan.root, err)
		}
	}
	for _, plan := range plans {
		header := journalHeader{Guard: plan.guard, GuardBefore: plan.guardBefore, OS: sourceOS, Summary: plan.summary}
		if err := writeJournal(plan.root, id, header, plan.items); err != nil {
			return err
		}
	}
	return nil
}

// restoreRoot opens a live root and makes sure that the restore folder in it is
// a real folder.
func restoreRoot(root, id string) (*os.Root, error) {
	if err := os.MkdirAll(root, 0o755); err != nil {
		return nil, err
	}
	rt, err := os.OpenRoot(root)
	if err != nil {
		return nil, err
	}
	for _, dir := range []string{desktopbackup.RestoreDirName, path.Join(desktopbackup.RestoreDirName, id)} {
		err := rt.Mkdir(dir, 0o700)
		if err == nil || errors.Is(err, fs.ErrExist) {
			info, statErr := rt.Lstat(dir)
			if statErr == nil && info.IsDir() && info.Mode()&(fs.ModeSymlink|fs.ModeIrregular) == 0 {
				continue
			}
			err = fmt.Errorf("%s is not a real folder", filepath.Join(root, dir))
		}
		rt.Close()
		return nil, err
	}
	return rt, nil
}

// extractRoot fills <id>/new of one root. Without a journal nothing was moved,
// so an earlier half-written new/ can be thrown away.
func extractRoot(ctx context.Context, pl *Payload, plan *rootPlan, id, sourceOS string, done func(int)) error {
	rt, err := restoreRoot(plan.root, id)
	if err != nil {
		return err
	}
	defer rt.Close()
	stage := path.Join(desktopbackup.RestoreDirName, id, newDir)
	if err := rt.RemoveAll(stage); err != nil {
		return err
	}
	var folders []string
	folderEntries := map[string]desktopbackup.Entry{}
	for _, it := range plan.items {
		if it.Kind != kindProject && it.Kind != kindFile {
			continue
		}
		rels := make([]string, 0, len(it.content))
		for rel := range it.content {
			rels = append(rels, rel)
		}
		slices.Sort(rels)
		if it.Kind == kindProject {
			dest := path.Join(stage, it.Dest)
			if err := rt.MkdirAll(dest, 0o700); err != nil {
				return err
			}
			folders = append(folders, dest)
		}
		for _, rel := range rels {
			if err := ctx.Err(); err != nil {
				return err
			}
			e, dest := it.content[rel], path.Join(stage, it.Dest, rel)
			if e.Dir {
				if err := rt.MkdirAll(dest, 0o700); err != nil {
					return err
				}
				folders, folderEntries[dest] = append(folders, dest), e
				continue
			}
			if err := rt.MkdirAll(path.Dir(dest), 0o700); err != nil {
				return err
			}
			for dir := path.Dir(dest); it.Kind == kindProject && len(dir) > len(stage)+len(it.Dest)+1; dir = path.Dir(dir) {
				folders = append(folders, dir)
			}
			if err := extractFile(rt, dest, pl.files[e.Path], e, sourceOS); err != nil {
				return err
			}
			done(1)
		}
	}
	// Folder modes and times come last, innermost first.
	sort.Sort(sort.Reverse(sort.StringSlice(folders)))
	for _, dir := range slices.Compact(folders) {
		e := folderEntries[dir]
		if err := rt.Chmod(dir, modes(sourceOS, e.Mode, true)); err != nil {
			return err
		}
		setTime(rt, dir, e.MTime)
	}
	if _, err := rt.Lstat(stage); errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	return fileutil.SyncTree(filepath.Join(plan.root, filepath.FromSlash(stage)))
}

func extractFile(rt *os.Root, dest string, f *zip.File, e desktopbackup.Entry, sourceOS string) error {
	out, err := rt.OpenFile(dest, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	err = copyVerified(out, f, e)
	if closeErr := out.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	if err := rt.Chmod(dest, modes(sourceOS, e.Mode, false)); err != nil {
		return err
	}
	setTime(rt, dest, e.MTime)
	return nil
}

// setTime restores a modification time. It is cosmetic, so a file system that
// refuses it does not fail the restore.
func setTime(rt *os.Root, name string, unix int64) {
	if unix > 0 {
		t := time.Unix(unix, 0)
		_ = rt.Chtimes(name, t, t)
	}
}
