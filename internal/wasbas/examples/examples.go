// Package examples is the WasBas demo gallery (Part 0 sections 4.5 and 9):
// console and graphics programs that show what WasBas can do, one folder <id>/ each with
// main.bas, optional module files <name>.bas (Import, spec section 3.9),
// meta.json and an optional assets/ folder of model, music, sound and picture files
// (P6-15). The test files next to them (expect.out, expect.screen,
// expect.json) are not embedded.
package examples

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"regexp"
	"sort"
	"strings"
	"sync"

	"aurago/internal/wasbas/project"
)

//go:generate python ../../../scripts/wasbas/build-examples.py
//go:embed gallery.zip
var galleryZIP []byte

// modulePattern matches the file name of a demo module.
var modulePattern = regexp.MustCompile(`^[a-z][a-z0-9]*\.bas$`)

// entryPath is where main.bas lives in the project a demo opens as.
const entryPath = "src/main.bas"

// manifestText is the wasbas.json of every demo project.
const manifestText = "{\n  \"entry\": \"src/main.bas\"\n}\n"

// Summary describes one demo in the gallery.
type Summary struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Description string   `json:"description"`
	Tags        []string `json:"tags"`
	Order       int      `json:"order"`
}

// Detail is one demo with its project files and its assets.
type Detail struct {
	Summary
	Files  []project.File `json:"-"` // wasbas.json, src/main.bas, then src/<module>.bas sorted
	Assets []Asset        `json:"-"` // assets/<name> sorted; none without an assets/ folder
}

// Asset is one file of a demo's assets/ folder (P6-15). Path is
// "assets/<name>", the path a program loads it by; the detail route sends Data
// as base64.
type Asset struct {
	Path string `json:"path"`
	Data []byte `json:"data"`
}

// The asset limits of P6-15: the folder name, the size caps per file and per
// demo, and the number of files per demo. assetPattern is the file name: a
// lowercase name of up to 64 characters with an allowed extension. The
// IDE checks the same limits again before it writes (wasbas-project.js).
const (
	assetDir          = "assets"
	maxAssetBytes     = 512 << 10
	maxDemoAssetBytes = 2 << 20
	maxDemoAssets     = 32
)

var assetPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,63}\.(glb|wav|mid|midi|mod|bfxr|png|jpg)$`)

// meta is the decoded meta.json of a demo.
type meta struct {
	ID          string            `json:"id"`
	Order       int               `json:"order"`
	Tags        []string          `json:"tags"`
	Title       map[string]string `json:"title"`
	Description map[string]string `json:"description"`
}

// demo is one loaded demo.
type demo struct {
	meta    meta
	source  string
	modules []project.File // module files with their src/ path, sorted by name
	assets  []Asset        // the assets/ folder, sorted by name (P6-15)
}

var (
	loadOnce sync.Once
	demos    []demo
	problems []string
)

// List returns all demos sorted by Order, localized ("de" or EN fallback).
func List(lang string) []Summary {
	ds := all()
	out := make([]Summary, 0, len(ds))
	for _, d := range ds {
		out = append(out, d.summary(lang))
	}
	return out
}

// Get returns one demo; ok is false for an unknown id.
func Get(id, lang string) (Detail, bool) {
	for _, d := range all() {
		if d.meta.ID != id {
			continue
		}
		files := []project.File{
			{Path: project.ManifestName, Text: manifestText},
			{Path: entryPath, Text: d.source},
		}
		files = append(files, d.modules...)
		var assets []Asset
		for _, a := range d.assets {
			assets = append(assets, Asset{Path: a.Path, Data: bytes.Clone(a.Data)})
		}
		return Detail{Summary: d.summary(lang), Files: files, Assets: assets}, true
	}
	return Detail{}, false
}

// IDs returns the ids in Order.
func IDs() []string {
	ds := all()
	out := make([]string, 0, len(ds))
	for _, d := range ds {
		out = append(out, d.meta.ID)
	}
	return out
}

// all returns the demos sorted by Order and loads them on first use.
func all() []demo {
	loadOnce.Do(func() {
		gallery, err := zip.NewReader(bytes.NewReader(galleryZIP), int64(len(galleryZIP)))
		if err != nil {
			problems = []string{fmt.Sprintf("open embedded gallery: %v", err)}
			return
		}
		demos, problems = loadAll(gallery)
	})
	return demos
}

// loadProblems lists the demo folders the loader skipped and why.
func loadProblems() []string {
	all()
	return problems
}

// loadAll loads every folder of fsys as a demo. A folder with a missing or
// invalid meta.json or main.bas is skipped and reported in the second result.
func loadAll(fsys fs.FS) ([]demo, []string) {
	entries, err := fs.ReadDir(fsys, ".")
	if err != nil {
		return nil, []string{err.Error()}
	}
	var out []demo
	var bad []string
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		d, err := loadDemo(fsys, e.Name())
		if err != nil {
			bad = append(bad, e.Name()+": "+err.Error())
			continue
		}
		out = append(out, d)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].meta.Order != out[j].meta.Order {
			return out[i].meta.Order < out[j].meta.Order
		}
		return out[i].meta.ID < out[j].meta.ID
	})
	return out, bad
}

// loadDemo reads one demo folder. The id must equal the folder name and the
// English title and description must be set; main.bas is normalized to LF.
func loadDemo(fsys fs.FS, dir string) (demo, error) {
	raw, err := fs.ReadFile(fsys, path.Join(dir, "meta.json"))
	if err != nil {
		return demo{}, err
	}
	m, err := decodeMeta(raw)
	if err != nil {
		return demo{}, fmt.Errorf("meta.json: %w", err)
	}
	if m.ID != dir {
		return demo{}, fmt.Errorf("meta.json: id %q differs from the folder name", m.ID)
	}
	if m.Title["en"] == "" || m.Description["en"] == "" {
		return demo{}, errors.New("meta.json: the English title and description are required")
	}
	src, err := fs.ReadFile(fsys, path.Join(dir, "main.bas"))
	if err != nil {
		return demo{}, err
	}
	d := demo{meta: m, source: strings.ReplaceAll(string(src), "\r\n", "\n")}
	entries, err := fs.ReadDir(fsys, dir)
	if err != nil {
		return demo{}, err
	}
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || name == "main.bas" || !modulePattern.MatchString(name) {
			continue
		}
		text, err := fs.ReadFile(fsys, path.Join(dir, name))
		if err != nil {
			return demo{}, err
		}
		d.modules = append(d.modules, project.File{Path: "src/" + name, Text: strings.ReplaceAll(string(text), "\r\n", "\n")})
	}
	sort.Slice(d.modules, func(i, j int) bool { return d.modules[i].Path < d.modules[j].Path })
	if d.assets, err = loadAssets(fsys, dir); err != nil {
		return demo{}, err
	}
	return d, nil
}

// loadAssets reads the assets/ folder of the demo in dir (P6-15). A missing
// folder gives none. Otherwise every entry must be a file named by
// assetPattern, non-empty and at most maxAssetBytes, and together at most
// maxDemoAssetBytes in at most maxDemoAssets files; anything else is an error,
// so the gallery never ships an asset the IDE would refuse.
func loadAssets(fsys fs.FS, dir string) ([]Asset, error) {
	entries, err := fs.ReadDir(fsys, path.Join(dir, assetDir))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if len(entries) > maxDemoAssets {
		return nil, fmt.Errorf("%s: %d files, the limit is %d", assetDir, len(entries), maxDemoAssets)
	}
	var out []Asset
	total := 0
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || !assetPattern.MatchString(name) {
			return nil, fmt.Errorf("%s/%s: not a lowercase .glb, .wav, .mid, .midi, .mod, .bfxr, .png or .jpg file", assetDir, name)
		}
		data, err := fs.ReadFile(fsys, path.Join(dir, assetDir, name))
		if err != nil {
			return nil, err
		}
		if len(data) == 0 || len(data) > maxAssetBytes {
			return nil, fmt.Errorf("%s/%s: %d bytes, want 1 to %d", assetDir, name, len(data), maxAssetBytes)
		}
		if total += len(data); total > maxDemoAssetBytes {
			return nil, fmt.Errorf("%s: more than %d bytes in all", assetDir, maxDemoAssetBytes)
		}
		out = append(out, Asset{Path: assetDir + "/" + name, Data: data})
	}
	return out, nil
}

// decodeMeta parses meta.json strictly: unknown fields are an error.
func decodeMeta(raw []byte) (meta, error) {
	var m meta
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&m); err != nil {
		return meta{}, err
	}
	return m, nil
}

// summary localizes a demo. Tags is a copy, so callers may change it.
func (d demo) summary(lang string) Summary {
	return Summary{ID: d.meta.ID, Title: pick(d.meta.Title, lang), Description: pick(d.meta.Description, lang), Tags: append([]string{}, d.meta.Tags...), Order: d.meta.Order}
}

// pick returns the German text for "de", "de-DE" or "de_AT" when there is
// one, and the English text otherwise.
func pick(texts map[string]string, lang string) string {
	l := strings.ToLower(lang)
	if l == "de" || strings.HasPrefix(l, "de-") || strings.HasPrefix(l, "de_") {
		if s := texts["de"]; s != "" {
			return s
		}
	}
	return texts["en"]
}
