package server

import (
	"crypto/sha256"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// studioTree describes every folder, file and link below dir: type, permission bits (not
// on Windows, which has none) and content. .git is left out.
func studioTree(t *testing.T, dir string) string {
	t.Helper()
	var b strings.Builder
	err := filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.Name() == ".git" {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		rel, _ := filepath.Rel(dir, path)
		info, err := d.Info()
		if err != nil {
			return err
		}
		mode := info.Mode().Perm()
		if runtime.GOOS == "windows" {
			mode = 0
		}
		content := ""
		switch {
		case info.Mode()&fs.ModeSymlink != 0:
			mode = 0
			if content, err = os.Readlink(path); err != nil {
				return err
			}
		case info.Mode().IsRegular():
			raw, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			content = fmt.Sprintf("%x", sha256.Sum256(raw))
		}
		fmt.Fprintf(&b, "%s %s %o %s\n", filepath.ToSlash(rel), info.Mode().Type(), mode, content)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return b.String()
}

func studioTreeHash(t *testing.T, dir string) string {
	t.Helper()
	return fmt.Sprintf("%x", sha256.Sum256([]byte(studioTree(t, dir))))
}
