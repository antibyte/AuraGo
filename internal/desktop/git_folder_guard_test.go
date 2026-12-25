package desktop

import (
	"archive/zip"
	"context"
	"errors"
	"maps"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
)

// The settings and hooks of a repository are commands. The agent must not write them with a
// tool for files, for which nobody asks the user.
func TestAgentCannotChangeGitFolders(t *testing.T) {
	ctx := context.Background()
	always := func(FileWriteState) error { return nil }
	zipped := func(names ...string) string {
		var out strings.Builder
		archive := zip.NewWriter(&out)
		for _, name := range names {
			file, err := archive.Create(name)
			if err == nil && !strings.HasSuffix(name, "/") {
				_, err = file.Write([]byte("x"))
			}
			if err != nil {
				t.Fatal(err)
			}
		}
		if err := archive.Close(); err != nil {
			t.Fatal(err)
		}
		return out.String()
	}
	app := AppManifest{ID: "clock", Name: "Clock", Entry: "index.html"}
	type change func(s *Service, source string) error
	cases := map[string]change{
		"new file":           func(s *Service, by string) error { return s.WriteFile(ctx, "new/.git/config", "x", by) },
		"existing file":      func(s *Service, by string) error { return s.WriteFile(ctx, "project/.git/config", "x", by) },
		"file .git":          func(s *Service, by string) error { return s.WriteFile(ctx, "src/.git", "gitdir: ../x", by) },
		"bytes":              func(s *Service, by string) error { return s.WriteFileBytes(ctx, "project/.git/x", []byte("x"), by) },
		"upper case":         func(s *Service, by string) error { return s.WriteFile(ctx, "src/.GIT/config", "x", by) },
		"short name":         func(s *Service, by string) error { return s.WriteFile(ctx, "src/git~1/config", "x", by) },
		"ignored characters": func(s *Service, by string) error { return s.WriteFile(ctx, "src/.g\u200cit/config", "x", by) },
		"stream": func(s *Service, by string) error {
			_, err := s.WriteFileStreamConditional(ctx, "src/.git/hooks/x", strings.NewReader("x"), 10, by, nil)
			return err
		},
		"folder":         func(s *Service, by string) error { return s.CreateDirectory(ctx, "src/.git/objects", by) },
		"move to":        func(s *Service, by string) error { return s.MovePath(ctx, "a.txt", "src/.git", by) },
		"move into":      func(s *Service, by string) error { return s.MovePath(ctx, "a.txt", "project/.git/x", by) },
		"move from":      func(s *Service, by string) error { return s.MovePath(ctx, "project/.git/config", "b.txt", by) },
		"rename a clone": func(s *Service, by string) error { return s.MovePath(ctx, "project", "other", by) },
		"folder around":  func(s *Service, by string) error { return s.MovePath(ctx, "above", "other", by) },
		"move with a receipt": func(s *Service, by string) error {
			_, _, err := s.MovePathWithReceipt(ctx, "src/meta", "src/.git", by, nil)
			return err
		},
		"copy to":     func(s *Service, by string) error { return s.CopyPath(ctx, "src/meta", "src/.git", by) },
		"copy around": func(s *Service, by string) error { return s.CopyPath(ctx, "above", "other", by) },
		"copy over": func(s *Service, by string) error {
			return s.CopyPathConditional(ctx, "a.txt", "project/.git/config", by, always)
		},
		"copy from":      func(s *Service, by string) error { return s.CopyPath(ctx, "project/.git", "meta", by) },
		"delete":         func(s *Service, by string) error { return s.DeletePath(ctx, "project/.git", by) },
		"delete a file":  func(s *Service, by string) error { return s.DeletePath(ctx, "project/.git/config", by) },
		"delete a clone": func(s *Service, by string) error { return s.DeletePath(ctx, "project", by) },
		"delete around":  func(s *Service, by string) error { return s.DeletePath(ctx, "above", by) },
		"archive":        func(s *Service, by string) error { return s.ExtractArchive(ctx, "bad.zip", "out", by) },
		"archive into":   func(s *Service, by string) error { return s.ExtractArchive(ctx, "good.zip", "project/.git", by) },
		"pack into": func(s *Service, by string) error {
			return s.CreateArchive(ctx, []string{"a.txt"}, "project/.git/a.zip", by)
		},
		"app with a repository": func(s *Service, by string) error {
			return s.InstallApp(ctx, app, map[string]string{"index.html": "<p>one", ".git/config": "x"}, by)
		},
		"app over a repository": func(s *Service, by string) error {
			installed := app
			installed.ID = "mine"
			return s.InstallApp(ctx, installed, map[string]string{"index.html": "<p>two"}, by)
		},
		"delete an app with a repository": func(s *Service, by string) error { return s.DeleteApp(ctx, "mine", by) },
	}
	if runtime.GOOS != "windows" {
		cases["folder through a link"] = func(s *Service, by string) error { return s.CreateDirectory(ctx, "link/x", by) }
		cases["delete through a link"] = func(s *Service, by string) error { return s.DeletePath(ctx, "link/config", by) }
	}
	prepare := func(t *testing.T) *Service {
		s := testService(t)
		for path, content := range map[string]string{"a.txt": "a", "project/.git/config": "[core]", "project/main.go": "x", "above/one/two/.git/HEAD": "x", "src/meta/config": "x", "src/b.txt": "b",
			"bad.zip": zipped("a.txt", "deep/.git/config"), "good.zip": zipped("a.txt")} {
			if err := s.WriteFileBytes(ctx, path, []byte(content), SourceUser); err != nil {
				t.Fatal(err)
			}
		}
		installed := app
		installed.ID = "mine"
		if err := s.InstallApp(ctx, installed, map[string]string{"index.html": "<p>one"}, SourceUser); err != nil {
			t.Fatal(err)
		}
		if err := s.WriteFile(ctx, "Apps/mine/.git/config", "[core]", SourceUser); err != nil {
			t.Fatal(err)
		}
		if runtime.GOOS != "windows" {
			if err := os.Symlink(filepath.Join(s.Config().WorkspaceDir, "project", ".git"), filepath.Join(s.Config().WorkspaceDir, "link")); err != nil {
				t.Fatal(err)
			}
		}
		return s
	}
	refusing := prepare(t)
	before := desktopTree(t, refusing.Config().WorkspaceDir)
	for _, name := range slices.Sorted(maps.Keys(cases)) {
		t.Run(name, func(t *testing.T) {
			if err := cases[name](refusing, SourceAgent); !errors.Is(err, ErrAgentGitFolder) {
				t.Errorf("the agent got %v", err)
			}
			if after := desktopTree(t, refusing.Config().WorkspaceDir); !maps.Equal(after, before) {
				t.Errorf("the agent has changed something")
				before = after
			}
			// The same change by the user is none of the business of this rule.
			if err := cases[name](prepare(t), SourceUser); err != nil {
				t.Errorf("the user got %v", err)
			}
		})
	}

	s := prepare(t)
	for name, change := range map[string]func() error{
		"names that only look like it": func() error { return s.WriteFile(ctx, "src/.gitignore", "x", SourceAgent) },
		"next to it":                   func() error { return s.WriteFile(ctx, "project/main.go", "y", SourceAgent) },
		"a folder of GitHub":           func() error { return s.WriteFile(ctx, "project/.github/workflows/a.yml", "y", SourceAgent) },
		"a folder without one":         func() error { return s.MovePath(ctx, "src", "lib", SourceAgent) },
		"a harmless archive":           func() error { return s.ExtractArchive(ctx, "good.zip", "out", SourceAgent) },
		"an app":                       func() error { return s.InstallApp(ctx, app, map[string]string{"index.html": "<p>one"}, SourceAgent) },
		"a deletion next to it":        func() error { return s.DeletePath(ctx, "project/main.go", SourceAgent) },
	} {
		if err := change(); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
	if content, _, err := s.ReadFileBytes(ctx, "project/.git/config"); err != nil || string(content) != "[core]" {
		t.Errorf("reading: %q %v", content, err)
	}
}
