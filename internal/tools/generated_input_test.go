package tools

import (
	"bytes"
	"encoding/json"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"

	"github.com/phpdave11/gofpdf"
)

func TestGeneratedInputHandoffs(t *testing.T) {
	dir := t.TempDir()
	cfg := &config.Config{}
	cfg.Directories.WorkspaceDir = filepath.Join(dir, "agent_workspace", "workdir")
	cfg.Directories.DataDir = filepath.Join(dir, "data")
	cfg.Tools.DocumentCreator.OutputDir = filepath.Join(dir, "reports")
	images := filepath.Join(cfg.Directories.DataDir, "generated_images")
	for _, d := range []string{cfg.Directories.WorkspaceDir, cfg.Tools.DocumentCreator.OutputDir, images} {
		if err := os.MkdirAll(d, 0o700); err != nil {
			t.Fatal(err)
		}
	}
	db, err := InitMediaRegistryDB(filepath.Join(dir, "registry.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	inputs := GeneratedInputs{Config: cfg, RegistryDB: db}
	register := func(path, prefix, media, source string, data []byte) string {
		t.Helper()
		if err := os.WriteFile(path, data, 0o600); err != nil {
			t.Fatal(err)
		}
		hash, err := ComputeMediaFileHash(path)
		if err != nil {
			t.Fatal(err)
		}
		name := filepath.Base(path)
		web := "/files/" + prefix + "/" + name
		if _, dup, err := RegisterMedia(db, MediaItem{MediaType: media, SourceTool: source, Filename: name, FilePath: path, WebPath: web, Hash: hash}); err != nil || dup {
			t.Fatalf("register: %v, duplicate %v", err, dup)
		}
		return web
	}
	var buf bytes.Buffer
	doc := gofpdf.New("P", "mm", "A4", "")
	doc.SetFont("Helvetica", "", 12)
	doc.AddPage()
	doc.Text(20, 20, "Orbit")
	if err := doc.Output(&buf); err != nil {
		t.Fatal(err)
	}
	pdfPath := filepath.Join(cfg.Tools.DocumentCreator.OutputDir, "test.pdf")
	pdfWeb := register(pdfPath, "documents", "document", "document_creator", buf.Bytes())
	for _, ref := range []string{pdfPath, pdfWeb} {
		root, staged, done, err := inputs.PDFInput(ref)
		if err != nil {
			t.Fatal(err)
		}
		if result := ExecutePDFExtract(root, staged); !strings.Contains(result, "Orbit") {
			t.Error(result)
		}
		if result := ExecutePDFOperations(root, "page_count", staged, "", "", "", "", ""); !strings.Contains(result, `"pages":1`) {
			t.Error(result)
		}
		done()
		if _, err := os.Stat(staged); !os.IsNotExist(err) {
			t.Error("temporary input survived cleanup")
		}
	}
	buf.Reset()
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 20, 10))); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(images, "img_test.png")
	web := register(path, "generated_images", "image", "generate_image", buf.Bytes())
	process := func(op, src, dst string) imageResult {
		t.Helper()
		raw := inputs.ExecuteImageProcessing(cfg.Directories.WorkspaceDir, op, src, dst, "", 10, 0, 0, 0, 0, 0, 0, 0)
		var result imageResult
		if err := json.Unmarshal([]byte(raw), &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	if got := process("info", web, ""); got.File != web || got.Width != 20 || got.Height != 10 {
		t.Fatal(got)
	}
	if got := process("resize", path, "small.png"); got.Status != "success" {
		t.Fatal(got)
	}
	if got := process("info", "small.png", ""); got.Width != 10 || got.Height != 5 {
		t.Fatal(got)
	}
	for _, dst := range []string{"", path, "../../out.png"} {
		if got := process("resize", web, dst); got.Status != "error" {
			t.Errorf("unsafe output %q: %+v", dst, got)
		}
	}
	if raw, err := os.ReadFile(path); err != nil || !bytes.Equal(raw, buf.Bytes()) {
		t.Fatal("original changed")
	}
	for _, ref := range []string{pdfPath, pdfWeb, "/files/generated_images/img_unknown.png", "/files/generated_images/../generated_images/img_test.png"} {
		if got := process("info", ref, ""); got.Status != "error" {
			t.Errorf("unexpected access for %q: %+v", ref, got)
		}
	}
	if err := os.WriteFile(pdfPath, buf.Bytes(), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, _, _, err := inputs.PDFInput(pdfPath); err == nil {
		t.Error("stale PDF registration granted access")
	}
	if _, err := db.Exec("UPDATE media_items SET deleted=1 WHERE web_path=?", web); err != nil {
		t.Fatal(err)
	}
	if got := process("info", web, ""); got.Status != "error" {
		t.Error("deleted image registration granted access")
	}
}

func TestReadGeneratedFileRefusesSymlink(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "original"), []byte("data"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("original", filepath.Join(dir, "linked")); err != nil {
		t.Skipf("symlink unavailable: %v", err)
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	if _, err := readGeneratedFile(root, "linked"); err == nil {
		t.Fatal("accepted linked input")
	}
}
