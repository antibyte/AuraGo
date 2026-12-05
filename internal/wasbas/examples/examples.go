// Package examples is the WasBas demo gallery (Part 0 sections 4.5 and 9):
// console and graphics programs that show what WasBas can do, one folder <id>/ each with
// main.bas and meta.json. The test files next to them (expect.out,
// expect.screen, expect.json) are not embedded.
package examples

import (
	"bytes"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"sort"
	"strings"
	"sync"

	"aurago/internal/wasbas/project"
)

//go:embed */main.bas */meta.json
var demoFS embed.FS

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

// Detail is one demo with its project files.
type Detail struct {
	Summary
	Files []project.File `json:"-"` // wasbas.json + src/main.bas, in this order
}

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
	meta   meta
	source string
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
		return Detail{Summary: d.summary(lang), Files: files}, true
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
	loadOnce.Do(func() { demos, problems = loadAll(demoFS) })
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
	return demo{meta: m, source: strings.ReplaceAll(string(src), "\r\n", "\n")}, nil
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
