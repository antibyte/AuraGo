package project

import (
	"encoding/json"
	"path"
	"strings"
)

// Manifest is the content of wasbas.json. Dialect is the default dialect of
// the project's .bas files: "qb" makes them QB, and "", "default" and
// "modern" make them modern. A '$DIALECT line on line 1 of a file overrides
// it (P4b-3, CR-B3).
type Manifest struct {
	Entry   string          `json:"entry,omitempty"`
	Dialect string          `json:"dialect,omitempty"`
	Options ManifestOptions `json:"options"`
}

// ManifestOptions are the compile options of the manifest; Explicit nil means
// true.
type ManifestOptions struct {
	Checked  bool  `json:"checked,omitempty"`
	Explicit *bool `json:"explicit,omitempty"`
}

// parseManifest decodes text; any error, a type error included, leaves the
// manifest zero.
func parseManifest(text string) Manifest {
	var m Manifest
	if err := json.Unmarshal([]byte(text), &m); err != nil {
		return Manifest{}
	}
	return m
}

// cleanPath turns p into the project form: forward slashes and no "./".
func cleanPath(p string) string {
	p = strings.ReplaceAll(p, "\x5c", "/")
	if p == "" {
		return ""
	}
	return path.Clean(p)
}

func isBas(p string) bool { return strings.EqualFold(path.Ext(p), ".bas") }

// resolveEntry applies the entry rule: the manifest entry, else src/main.bas,
// else main.bas, else the only .bas file, else "".
func resolveEntry(p *Project) string {
	if p.Manifest.Entry != "" {
		return cleanPath(p.Manifest.Entry)
	}
	var bas []string
	for _, f := range p.Files {
		if isBas(f.Path) {
			bas = append(bas, f.Path)
		}
	}
	for _, want := range []string{"src/main.bas", "main.bas"} {
		for _, b := range bas {
			if b == want {
				return want
			}
		}
	}
	if len(bas) == 1 {
		return bas[0]
	}
	return ""
}
