package restorepending

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"aurago/internal/config"
	"aurago/internal/desktopbackup"
	"aurago/internal/desktoprestore"
	"aurago/internal/fileutil"
)

// desktopRootsName records in the pending tree which folders the swap started
// with. It is only compared, never used as a destination.
const desktopRootsName = "desktop-roots.json"

// ErrDesktopRootsChanged is returned by Apply when an interrupted desktop swap
// meets other folders than it started with. The previous files are restored and
// the restore stays pending: reload the configuration and apply again.
var ErrDesktopRootsChanged = errors.New("die Ordner der Wiederherstellung haben sich seit dem Beginn geändert")

// DesktopPayload describes the desktop files of a pending restore, as returned
// by desktoprestore.WritePayload. For StageWithChanges, File is the path of the
// payload file; the manifest keeps its name in the pending directory.
type DesktopPayload struct {
	File    string `json:"file"`
	SHA256  string `json:"sha256"`
	Bytes   int64  `json:"bytes"`
	Entries int    `json:"entries"`
}

// movePayload moves the payload into the next pending directory.
func movePayload(next string, p DesktopPayload) (*DesktopPayload, error) {
	dest := filepath.Join(next, desktoprestore.PayloadName)
	if err := fileutil.Rename(p.File, dest); err != nil {
		// The source can be on another volume than the instance data.
		if copyErr := copyFile(p.File, dest, 0o600); copyErr != nil {
			return nil, fmt.Errorf("move desktop payload: %w", errors.Join(err, copyErr))
		}
		_ = os.Remove(p.File)
	}
	p.File = desktoprestore.PayloadName
	return &p, nil
}

// desktopRun is the desktop side of one apply: the payload and the protection
// of the data folders whose database is replaced.
type desktopRun struct {
	id, pending   string
	roots         desktopbackup.Roots
	payload       *DesktopPayload
	protect, keep []string
	private       func(string) bool
	cydDB, gameDB string // staged databases that replace the live ones
	log           *slog.Logger
}

// planDesktop returns nil when the restore neither brings desktop files nor
// replaces the CYD Creator or Game Maker database.
func planDesktop(configRoot, pending string, m Manifest, targets []target, opts Options) (*desktopRun, error) {
	d := &desktopRun{id: m.ID, pending: pending, payload: m.Desktop, log: opts.Logger}
	if d.log == nil {
		d.log = slog.Default()
	}
	// Without configured paths only the archive names identify the databases.
	dirs, err := resolveDirs(opts)
	if err != nil {
		dirs = Dirs{}
	}
	replaces := func(name, portable string) string {
		active := dirs.SQLite[config.SQLiteArchivePrefix+portable]
		for _, t := range targets {
			if !t.Dir && (strings.EqualFold(t.Clean, "data/"+name) || strings.EqualFold(t.Clean, config.SQLiteArchivePrefix+portable) ||
				active != "" && samePath(t.dest, active)) {
				return t.src
			}
		}
		return ""
	}
	d.cydDB = replaces("cyd_creator.db", "cyd_creator_path.db")
	d.gameDB = replaces("game_maker.db", "game_maker_path.db")
	if d.payload == nil && d.cydDB == "" && d.gameDB == "" {
		return nil, nil
	}
	if opts.ResolveDesktopRoots == nil {
		if d.payload != nil {
			return nil, errors.New("no resolver for the desktop folders")
		}
		d.log.Warn("[Restore] Desktop folders unknown; app data is not protected")
		return nil, nil
	}
	if d.roots, err = opts.ResolveDesktopRoots(); err != nil {
		return nil, fmt.Errorf("resolve desktop folders: %w", err)
	}
	if d.cydDB != "" && d.roots.CYDData != "" {
		d.protect = append(d.protect, d.roots.CYDData)
	}
	if d.gameDB != "" && d.roots.GameData != "" {
		d.protect = append(d.protect, d.roots.GameData)
	}
	// The payload must never replace what the restore itself or AuraGo owns.
	databases := []string{filepath.Join(configRoot, "config.yaml"), filepath.Join(dataDir(configRoot), "vault.bin")}
	for _, t := range targets {
		if !t.Dir {
			databases = append(databases, t.dest)
		}
	}
	for _, file := range dirs.SQLite {
		if abs, err := filepath.Abs(file); err == nil {
			databases = append(databases, abs)
		}
	}
	dataFolder := dirs.DataDir
	if dataFolder == "" {
		dataFolder = dataDir(configRoot)
	}
	// The same files that a backup leaves out of the desktop folders.
	d.private = desktopbackup.PrivateFiles(d.roots, desktopbackup.Own{
		ConfigPath: filepath.Join(configRoot, "config.yaml"), DataDir: dataFolder, Databases: databases,
	})
	// The roots have their links resolved, so compare in that spelling too.
	for _, file := range databases {
		resolved := filepath.Join(desktopbackup.ResolveRoot(filepath.Dir(file)), filepath.Base(file))
		for _, name := range []string{file, resolved} {
			d.keep = append(d.keep, name, name+"-wal", name+"-shm")
		}
	}
	return d, nil
}

func samePath(a, b string) bool {
	abs, err := filepath.Abs(b)
	if err != nil {
		return false
	}
	return desktopbackup.FoldKey(a, runtime.GOOS) == desktopbackup.FoldKey(abs, runtime.GOOS)
}

// sameRoots compares the recorded folders with the active ones; a restore that
// has not started yet matches.
func (d *desktopRun) sameRoots() (recorded bool, err error) {
	var before desktopbackup.Roots
	err = readJSON(filepath.Join(d.pending, desktopRootsName), &before)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return false, nil
	case err != nil:
		return true, err
	case before != d.roots:
		return true, fmt.Errorf("%w: vorher %+v, jetzt %+v", ErrDesktopRootsChanged, before, d.roots)
	}
	return true, nil
}

// prepare extracts the new files next to the live ones; nothing live changes.
func (d *desktopRun) prepare() error {
	recorded, err := d.sameRoots()
	if err != nil {
		return err
	}
	if !recorded {
		if err := writeJSON(filepath.Join(d.pending, desktopRootsName), d.roots); err != nil {
			return err
		}
	}
	var payload *desktoprestore.Payload
	if d.payload != nil {
		file := filepath.Join(d.pending, desktoprestore.PayloadName)
		if err := verifyPayload(file, *d.payload); err != nil {
			return err
		}
		if payload, err = desktoprestore.OpenPayload(file); err != nil {
			return err
		}
		defer payload.Close()
	}
	return desktoprestore.Prepare(context.Background(), payload, d.roots, d.id,
		desktoprestore.Options{Protect: d.protect, Keep: d.keep, Private: d.private, Logger: d.log})
}

func verifyPayload(file string, want DesktopPayload) error {
	info, err := os.Lstat(file)
	if err != nil || !info.Mode().IsRegular() || info.Size() != want.Bytes {
		return errors.New("die Desktop-Daten der Wiederherstellung fehlen oder sind unvollständig")
	}
	f, err := os.Open(file)
	if err != nil {
		return err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return err
	}
	if hex.EncodeToString(h.Sum(nil)) != want.SHA256 {
		return errors.New("die Desktop-Daten der Wiederherstellung sind beschädigt")
	}
	return nil
}

func (d *desktopRun) swap() error {
	return desktoprestore.Swap(context.Background(), d.roots, d.id, desktoprestore.SwapOptions{Logger: d.log})
}

func (d *desktopRun) rollback() error {
	return desktoprestore.Rollback(d.roots, d.id, desktoprestore.SwapOptions{Logger: d.log})
}

// abortDesktop rolls back a desktop swap that an earlier start began, when the
// pending restore can no longer be applied.
func abortDesktop(pending, id string, opts Options) error {
	if _, err := os.Lstat(filepath.Join(pending, desktopRootsName)); err != nil || opts.ResolveDesktopRoots == nil {
		return nil
	}
	d := &desktopRun{id: id, pending: pending, log: opts.Logger}
	var err error
	if d.roots, err = opts.ResolveDesktopRoots(); err != nil {
		return err
	}
	if _, err := d.sameRoots(); err != nil {
		return err
	}
	return d.rollback()
}

// summary is the desktop part of the result; nil when there is nothing to say.
func (d *desktopRun) summary() *desktoprestore.Summary {
	s, err := desktoprestore.Result(d.roots, d.id)
	if err != nil {
		d.log.Warn("[Restore] Desktop summary incomplete", "error", err)
	}
	if s.UnknownProjects, err = desktoprestore.UnknownProjects(d.roots, d.cydDB, d.gameDB); err != nil {
		d.log.Warn("[Restore] Live projects could not be compared with the restored databases", "error", err)
	}
	if d.payload == nil && len(s.KeptPaths) == 0 && len(s.UnknownProjects) == 0 {
		return nil
	}
	return &s
}

func (d *desktopRun) finish() { desktoprestore.Finish(d.roots, d.id, d.log) }
