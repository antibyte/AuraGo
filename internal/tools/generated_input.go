package tools

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"aurago/internal/config"
)

// GeneratedInputs binds read-only handoffs to live output records. It never
// extends the workspace used for writing or general filesystem access.
type GeneratedInputs struct {
	Config     *config.Config
	RegistryDB *sql.DB
}

func readGeneratedFile(root *os.Root, name string) ([]byte, error) {
	const limit = 50 << 20
	info, err := root.Lstat(name)
	if err != nil || !info.Mode().IsRegular() || info.Size() > limit {
		return nil, fmt.Errorf("generated input must be a regular file of at most 50 MiB")
	}
	f, err := root.Open(name)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	current, err := f.Stat()
	if err != nil || !os.SameFile(info, current) {
		return nil, fmt.Errorf("generated input changed while opening")
	}
	data, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) != info.Size() {
		return nil, fmt.Errorf("generated input size changed")
	}
	return data, nil
}

// PDFInput returns a private, read-only snapshot for Document Creator PDFs.
// Ordinary paths still go through the caller's existing workspace checks.
func (g GeneratedInputs) PDFInput(input string) (string, string, func(), error) {
	dir := g.Config.Tools.DocumentCreator.OutputDir
	if dir == "" {
		dir = "data/documents"
	}
	path, cleanup, err := g.stage(input, dir, "documents", "document", "document_creator")
	if cleanup != nil {
		return filepath.Dir(path), path, cleanup, nil
	}
	return g.Config.Directories.WorkspaceDir, input, func() {}, err
}

func (g GeneratedInputs) stage(input, dir, folder, kind, source string) (string, func(), error) {
	name := filepath.Base(input)
	if input == "" || !filepath.IsLocal(name) || name == "." || strings.ContainsAny(name, "/\\:") {
		return input, nil, nil
	}
	web := "/files/" + folder + "/" + name
	path := filepath.Join(dir, name)
	abs, err := filepath.Abs(path)
	if err != nil {
		return "", nil, err
	}
	if input != web && input != abs && input != path {
		return input, nil, nil
	}
	if kind == "document" && !strings.EqualFold(filepath.Ext(name), ".pdf") {
		return "", nil, fmt.Errorf("expected a generated PDF")
	}
	item, err := GetMediaByWebPath(g.RegistryDB, web)
	if err != nil || item == nil || item.MediaType != kind || item.SourceTool != source || item.Filename != name || item.WebPath != web || (item.FilePath != abs && item.FilePath != path) || item.Hash == "" {
		return "", nil, fmt.Errorf("no matching live generated %s record for %q", kind, name)
	}
	root, rel, err := rootedToolPath(abs)
	if err != nil {
		return "", nil, err
	}
	defer root.Close()
	data, err := readGeneratedFile(root, rel)
	if err != nil {
		return "", nil, err
	}
	sum := sha256.Sum256(data)
	if hex.EncodeToString(sum[:]) != item.Hash {
		return "", nil, fmt.Errorf("generated %s no longer matches its registration", kind)
	}
	staging, err := os.MkdirTemp("", "aurago-generated-*")
	if err != nil {
		return "", nil, err
	}
	cleanup := func() { _ = os.RemoveAll(staging) }
	copyPath := filepath.Join(staging, name)
	if err := os.WriteFile(copyPath, data, 0o600); err != nil {
		cleanup()
		return "", nil, err
	}
	return copyPath, cleanup, nil
}
