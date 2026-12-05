// Package project describes a WasBas project: its .bas files, the optional
// wasbas.json manifest and the resolved entry file (Part 0 section 4.5).
package project

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"unicode/utf8"
)

// ManifestName is the file name of the project manifest.
const ManifestName = "wasbas.json"

// Limits for a project. Load enforces them before reading; sema.CheckProject
// reports WB5003/WB5005 for in-memory projects that exceed them.
const (
	MaxFiles         = 200
	MaxSourceBytes   = 2 << 20
	MaxManifestBytes = 64 << 10
)

// File is one project file. Path is project-relative with forward slashes.
type File struct {
	Path string
	Text string
}

// Project is a set of files. Files holds the .bas files sorted by Path plus
// wasbas.json if present; ManifestText is "" without a manifest; Entry is the
// resolved entry path: the manifest entry, else "src/main.bas", else
// "main.bas", else the only .bas file, and "" if there is none.
type Project struct {
	Files        []File
	Manifest     Manifest
	ManifestText string
	Entry        string
}

// Single builds a one-file project: Files = [{Path: path, Text: text}],
// Entry = path.
func Single(path, text string) *Project {
	return &Project{Files: []File{{Path: path, Text: text}}, Entry: path}
}

// maxPathBytes bounds a project-relative path (ValidatePath).
const maxPathBytes = 240

// ValidatePath reports whether p is an acceptable project-relative path:
// non-empty, at most 240 bytes, valid UTF-8, no NUL, no ':' anywhere, does not start
// with '/' or a backslash, no "." or ".." segment after normalizing backslashes to
// '/', no empty segment (no "//", no trailing '/'), and no segment that ends with
// '.' or ' '.
func ValidatePath(p string) error {
	switch {
	case p == "":
		return errors.New("project: empty path")
	case len(p) > maxPathBytes:
		return fmt.Errorf("project: path is longer than %d bytes", maxPathBytes)
	case !utf8.ValidString(p):
		return errors.New("project: path is not valid UTF-8")
	case strings.IndexByte(p, 0) >= 0:
		return errors.New("project: path contains NUL")
	case strings.IndexByte(p, ':') >= 0:
		return errors.New("project: path contains ':'")
	case p[0] == '/' || p[0] == '\x5c':
		return errors.New("project: path is absolute")
	}
	for _, seg := range strings.Split(strings.ReplaceAll(p, "\x5c", "/"), "/") {
		switch {
		case seg == "":
			return errors.New("project: path has an empty segment")
		case seg == "." || seg == "..":
			return fmt.Errorf("project: path has a %q segment", seg)
		case strings.HasSuffix(seg, ".") || strings.HasSuffix(seg, " "):
			return errors.New("project: a path segment ends with '.' or ' '")
		}
	}
	return nil
}

// FromFiles builds a project from in-memory files (may include "wasbas.json").
// Files whose path fails ValidatePath are dropped first. Paths are normalized to
// forward slashes; files other than .bas and the root manifest are dropped.
// Invalid JSON leaves Manifest zero; sema reports WB6002.
func FromFiles(files []File) *Project {
	p := &Project{}
	for _, f := range files {
		if ValidatePath(f.Path) != nil {
			continue
		}
		path := cleanPath(f.Path)
		if path != ManifestName && !isBas(path) {
			continue
		}
		if path == ManifestName {
			p.ManifestText = f.Text
			if len(f.Text) <= MaxManifestBytes {
				p.Manifest = parseManifest(f.Text)
			}
		}
		p.Files = append(p.Files, File{Path: path, Text: f.Text})
	}
	sort.SliceStable(p.Files, func(i, j int) bool { return p.Files[i].Path < p.Files[j].Path })
	p.Entry = resolveEntry(p)
	return p
}

// Load reads a .bas file (giving Single(filepath.Base(path), text)) or a
// directory (every .bas file below it plus its wasbas.json). Errors are I/O
// errors and limit violations: only regular files are read (symlinks and
// junctions are refused), and the file count, the .bas bytes and the manifest
// size are checked before a file is read. Every read goes through
// io.LimitReader(limit+1), so a file that grows after the check still fails.
func Load(path string) (*Project, error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if !info.IsDir() {
		tooLarge := fmt.Errorf("project: %s is too large (limit %d bytes)", filepath.Base(path), MaxSourceBytes)
		if info.Size() > MaxSourceBytes {
			return nil, tooLarge
		}
		data, err := readLimited(path, MaxSourceBytes, tooLarge)
		if err != nil {
			return nil, err
		}
		return Single(filepath.Base(path), string(data)), nil
	}
	var files []File
	nBas, basBytes := 0, int64(0)
	err = filepath.WalkDir(path, func(name string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() {
			return nil
		}
		rel, err := filepath.Rel(path, name)
		if err != nil {
			return err
		}
		rel = filepath.ToSlash(rel)
		if rel != ManifestName && !isBas(rel) {
			return nil
		}
		if !d.Type().IsRegular() {
			return fmt.Errorf("project: %s is not a regular file", rel)
		}
		fi, err := d.Info()
		if err != nil {
			return err
		}
		var limit int64
		var tooLarge error
		if rel == ManifestName {
			limit = MaxManifestBytes
			tooLarge = fmt.Errorf("project: %s is too large (limit %d bytes)", rel, MaxManifestBytes)
		} else {
			nBas++
			if nBas > MaxFiles {
				return fmt.Errorf("project: too many files (limit %d)", MaxFiles)
			}
			limit = MaxSourceBytes - basBytes
			tooLarge = fmt.Errorf("project: sources too large (limit %d bytes)", MaxSourceBytes)
		}
		if fi.Size() > limit {
			return tooLarge
		}
		data, err := readLimited(name, limit, tooLarge)
		if err != nil {
			return err
		}
		if rel != ManifestName {
			basBytes += int64(len(data))
		}
		files = append(files, File{Path: rel, Text: string(data)})
		return nil
	})
	if err != nil {
		return nil, err
	}
	return FromFiles(files), nil
}

// readLimited reads name through io.LimitReader(limit+1). More than limit bytes
// (a file that grew after its size was checked) gives tooLarge.
func readLimited(name string, limit int64, tooLarge error) ([]byte, error) {
	f, err := os.Open(name)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, tooLarge
	}
	return data, nil
}
