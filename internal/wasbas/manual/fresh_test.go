package manual

import (
	"crypto/sha256"
	"encoding/hex"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// staleMessage is the failure text of Part 0 section 10.2.
const staleMessage = "ui/wasbas-manual is stale: run npm run build:wasbas-manual"

// pdfInfo is the pdf field of build.json (null until the first full build).
type pdfInfo struct {
	SHA256    string `json:"sha256"`
	Pages     int    `json:"pages"`
	InputHash string `json:"inputHash"`
}

// buildInfo is ui/wasbas-manual/build.json.
type buildInfo struct {
	Version    int               `json:"version"`
	SourceHash string            `json:"sourceHash"`
	Images     map[string]string `json:"images"`
	PDF        *pdfInfo          `json:"pdf"`
}

// TestFresh recomputes the source hash and checks the PDF and screenshot
// hashes recorded in build.json, that every screenshot examples.json names is
// in build.json and on disk, and that the PDF was built from the text outputs
// now on disk (pdf.inputHash). An --html-only or --no-pdf build leaves the PDF
// stale: a logged warning while manual.json says "coverage": "partial", an
// error when it says "complete" (handbook Part 0 section 20.2 B1). A missing
// screenshot is always an error.
func TestFresh(t *testing.T) {
	root := repoRoot(t)
	out := filepath.Join(root, "ui", "wasbas-manual")
	var manual struct {
		Coverage string `json:"coverage"`
	}
	readJSON(t, filepath.Join(root, "documentation", "wasbas-manual", "manual.json"), &manual)
	var info buildInfo
	readJSON(t, filepath.Join(out, "build.json"), &info)
	got, err := SourceHash(root)
	if err != nil {
		t.Fatal(err)
	}
	if got != info.SourceHash {
		t.Logf("source hash %s, build.json has %s", got, info.SourceHash)
		t.Fatal(staleMessage)
	}
	if info.PDF == nil {
		t.Errorf("build.json has no pdf entry: %s", staleMessage)
	} else {
		checkFileHash(t, filepath.Join(out, "wasbas-handbook.pdf"), info.PDF.SHA256)
		input, err := pdfInputHash(out, info.SourceHash)
		if err != nil {
			t.Fatal(err)
		}
		if input != info.PDF.InputHash {
			stale := "pdf.inputHash " + info.PDF.InputHash + ", the text outputs hash to " + input + ": the PDF is stale"
			if manual.Coverage == "complete" {
				t.Errorf("%s; %s", stale, staleMessage)
			} else {
				t.Logf("warning: %s; coverage is %q, so the full build at the end of the part refreshes it", stale, manual.Coverage)
			}
		}
	}
	for rel, want := range info.Images {
		checkFileHash(t, filepath.Join(out, filepath.FromSlash(rel)), want)
	}
	examples, err := LoadExamples(filepath.Join(out, "examples.json"))
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range examples {
		if e.Image == "" {
			continue
		}
		if _, ok := info.Images[e.Image]; !ok {
			t.Errorf("screenshot %s of example %s is not in build.json images: %s", e.Image, e.ID, staleMessage)
		}
		if _, err := os.Stat(filepath.Join(out, filepath.FromSlash(e.Image))); err != nil {
			t.Errorf("screenshot %s of example %s is missing on disk: %s", e.Image, e.ID, staleMessage)
		}
	}
}

// pdfInputHash recomputes build.json pdf.inputHash: SHA-256 over the
// sourceHash line and one "<path> <sha256 of the LF-normalized bytes>" line for
// every .json, .html and .svg file under out except build.json, sorted by path,
// each line ending in LF. scripts/wasbas-manual/build.mjs computes the same.
func pdfInputHash(out, sourceHash string) (string, error) {
	var rels []string
	err := filepath.WalkDir(out, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !d.Type().IsRegular() {
			return nil
		}
		rel, err := filepath.Rel(out, p)
		if err != nil {
			return err
		}
		rel = filepath.ToSlash(rel)
		if rel != "build.json" && textExts[extOf(rel)] {
			rels = append(rels, rel)
		}
		return nil
	})
	if err != nil {
		return "", err
	}
	slices.Sort(rels)
	var sb strings.Builder
	sb.WriteString(sourceHash + "\x0a")
	for _, rel := range rels {
		data, err := os.ReadFile(filepath.Join(out, filepath.FromSlash(rel)))
		if err != nil {
			return "", err
		}
		sum := sha256.Sum256(NormalizeContent(rel, data))
		sb.WriteString(rel + " " + hex.EncodeToString(sum[:]) + "\x0a")
	}
	sum := sha256.Sum256([]byte(sb.String()))
	return hex.EncodeToString(sum[:]), nil
}

// checkFileHash reports a missing file or a SHA-256 that differs from want.
func checkFileHash(t *testing.T, path, want string) {
	t.Helper()
	got, err := FileSHA256(path)
	if err != nil {
		t.Errorf("%v: %s", err, staleMessage)
		return
	}
	if got != want {
		t.Errorf("%s: sha256 %s, build.json has %s: %s", filepath.Base(path), got, want, staleMessage)
	}
}

// TestHashPin pins the hashed byte stream of a fixed two-file input; the Node
// test in scripts/wasbas-manual/markdown.test.mjs pins the same bytes.
func TestHashPin(t *testing.T) {
	files := []HashFile{
		{Path: "documentation/wasbas-manual/b.png", Data: []byte{0x89, '\r', '\n'}},
		{Path: "documentation/wasbas-manual/a.md", Data: []byte("x\r\ny\n")},
	}
	got := HashInput(files, []byte("R"), []byte("D"))
	want := "documentation/wasbas-manual/a.md\x00x\ny\n\x00documentation/wasbas-manual/b.png\x00\x89\r\n\x00reference\x00R\x00diagnostics\x00D\x00"
	if string(got) != want {
		t.Fatalf("hash input\n got %q\nwant %q", got, want)
	}
}
