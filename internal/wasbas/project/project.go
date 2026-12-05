// Package project describes a WasBas project: its .bas files, the optional
// wasbas.json manifest and the resolved entry file (Part 0 section 4.5).
package project

import (
	"io/fs"
	"os"
	"path/filepath"
	"sort"
)

// ManifestName is the file name of the project manifest.
const ManifestName = "wasbas.json"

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

// FromFiles builds a project from in-memory files (may include "wasbas.json").
// Paths are normalized to forward slashes; files other than .bas and the root
// manifest are dropped. Invalid JSON leaves Manifest zero; sema reports WB6002.
func FromFiles(files []File) *Project {
	p := &Project{}
	for _, f := range files {
		path := cleanPath(f.Path)
		if path != ManifestName && !isBas(path) {
			continue
		}
		if path == ManifestName {
			p.ManifestText = f.Text
			p.Manifest = parseManifest(f.Text)
		}
		p.Files = append(p.Files, File{Path: path, Text: f.Text})
	}
	sort.SliceStable(p.Files, func(i, j int) bool { return p.Files[i].Path < p.Files[j].Path })
	p.Entry = resolveEntry(p)
	return p
}

// Load reads a .bas file (giving Single(filepath.Base(path), text)) or a
// directory (every .bas file below it plus its wasbas.json). Errors are I/O
// errors only.
func Load(path string) (*Project, error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if !info.IsDir() {
		data, err := os.ReadFile(path)
		if err != nil {
			return nil, err
		}
		return Single(filepath.Base(path), string(data)), nil
	}
	var files []File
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
		data, err := os.ReadFile(name)
		if err != nil {
			return err
		}
		files = append(files, File{Path: rel, Text: string(data)})
		return nil
	})
	if err != nil {
		return nil, err
	}
	return FromFiles(files), nil
}
