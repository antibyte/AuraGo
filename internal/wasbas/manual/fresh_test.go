package manual

import (
	"path/filepath"
	"testing"
)

// staleMessage is the failure text of Part 0 section 10.2.
const staleMessage = "ui/wasbas-manual is stale: run npm run build:wasbas-manual"

// pdfInfo is the pdf field of build.json (null until the first full build).
type pdfInfo struct {
	SHA256 string `json:"sha256"`
	Pages  int    `json:"pages"`
}

// buildInfo is ui/wasbas-manual/build.json.
type buildInfo struct {
	Version    int               `json:"version"`
	SourceHash string            `json:"sourceHash"`
	Images     map[string]string `json:"images"`
	PDF        *pdfInfo          `json:"pdf"`
}

// TestFresh recomputes the source hash and checks the PDF and screenshot
// hashes recorded in build.json.
func TestFresh(t *testing.T) {
	root := repoRoot(t)
	out := filepath.Join(root, "ui", "wasbas-manual")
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
	if info.PDF != nil {
		checkFileHash(t, filepath.Join(out, "wasbas-handbook.pdf"), info.PDF.SHA256)
	}
	for rel, want := range info.Images {
		checkFileHash(t, filepath.Join(out, filepath.FromSlash(rel)), want)
	}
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
