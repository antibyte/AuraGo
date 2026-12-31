package desktoprestore

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"syscall"

	"aurago/internal/desktopbackup"
	"aurago/internal/fileutil"
)

// The journal of a root is one JSON line per move between a header and a seal.
// It is published by a rename, so it exists completely or not at all, and no
// move happens before it does.
type journalHeader struct {
	Guard       bool    `json:"guard,omitempty"`
	GuardBefore bool    `json:"guard_before,omitempty"`
	OS          string  `json:"os,omitempty"` // system of the archive
	Summary     Summary `json:"summary"`
}

type journalSeal struct {
	End   bool `json:"end"`
	Items int  `json:"items"`
}

type journal struct {
	journalHeader
	root  string
	items []item
}

func writeJournal(root, id string, header journalHeader, items []item) error {
	dir := restorePath(root, id)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return fmt.Errorf("create restore folder: %w", err)
	}
	f, err := os.CreateTemp(dir, journalName+".tmp-*")
	if err != nil {
		return fmt.Errorf("create move journal: %w", err)
	}
	defer os.Remove(f.Name())
	defer f.Close()
	w := bufio.NewWriter(f)
	enc := json.NewEncoder(w)
	err = enc.Encode(header)
	for i := 0; err == nil && i < len(items); i++ {
		err = enc.Encode(items[i])
	}
	if err == nil {
		err = enc.Encode(journalSeal{End: true, Items: len(items)})
	}
	if err == nil {
		err = w.Flush()
	}
	if err == nil {
		err = f.Sync()
	}
	if err == nil {
		err = f.Close()
	}
	if err == nil {
		err = fileutil.Rename(f.Name(), filepath.Join(dir, journalName))
	}
	if err != nil {
		return fmt.Errorf("write move journal: %w", err)
	}
	// Make the journal and the folders leading to it durable.
	for _, d := range []string{dir, filepath.Dir(dir), root} {
		if err := syncDir(d); err != nil {
			return err
		}
	}
	return nil
}

// readJournal returns nil without error when the root has no journal, which
// proves that nothing was moved there.
func readJournal(root, id string) (*journal, error) {
	file := filepath.Join(restorePath(root, id), journalName)
	info, err := os.Lstat(file)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	damaged := func(why any) error { return fmt.Errorf("%w: %s: %v", ErrJournal, file, why) }
	if err != nil || !info.Mode().IsRegular() {
		return nil, damaged("not a readable file")
	}
	f, err := os.Open(file)
	if err != nil {
		return nil, damaged(err)
	}
	defer f.Close()
	dec := json.NewDecoder(f)
	j := &journal{root: root}
	if err := dec.Decode(&j.journalHeader); err != nil {
		return nil, damaged(err)
	}
	for {
		var line struct {
			item
			journalSeal
		}
		if err := dec.Decode(&line); err != nil {
			return nil, damaged(err)
		}
		if line.End {
			if line.Items != len(j.items) || !errors.Is(dec.Decode(&struct{}{}), io.EOF) {
				return nil, damaged("wrong seal")
			}
			return j, nil
		}
		switch line.Kind {
		case kindDir, kindAside, kindProject, kindFile:
		default:
			return nil, damaged("unknown item kind")
		}
		// The destination stays below the root whatever the file says.
		if !filepath.IsLocal(filepath.FromSlash(line.Dest)) || desktopbackup.CheckPath(line.Dest, runtime.GOOS) != nil || reserved(line.Dest) {
			return nil, damaged("unsafe destination")
		}
		j.items = append(j.items, line.item)
	}
}

// loadJournals reads the journals of all roots before anything is moved.
func loadJournals(r desktopbackup.Roots, id string) ([]*journal, error) {
	if err := checkID(id); err != nil {
		return nil, err
	}
	var journals []*journal
	var errs []error
	for _, root := range distinctRoots(r) {
		j, err := readJournal(root, id)
		if err != nil {
			errs = append(errs, err)
		} else if j != nil {
			journals = append(journals, j)
		}
	}
	return journals, errors.Join(errs...)
}

// syncDir makes renames inside dir durable. Windows has no directory fsync.
func syncDir(dir string) error {
	if runtime.GOOS == "windows" {
		return nil
	}
	f, err := os.Open(dir)
	if err != nil {
		return fmt.Errorf("open folder to sync: %w", err)
	}
	defer f.Close()
	if err := f.Sync(); err != nil && !errors.Is(err, syscall.EINVAL) && !errors.Is(err, errors.ErrUnsupported) {
		return fmt.Errorf("sync folder %s: %w", dir, err)
	}
	return nil
}
