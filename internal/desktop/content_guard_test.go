package desktop

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
)

type nameGuard struct{ reads, writes, deletes []string }

var errGuarded = errors.New("guarded")

func (g *nameGuard) CheckRead(path string, content []byte) error {
	g.reads = append(g.reads, path+"="+string(content))
	return g.check(path, content)
}

func (g *nameGuard) CheckReplace(path string, content []byte) error {
	g.writes = append(g.writes, path+"="+string(content))
	return g.check(path, content)
}

func (g *nameGuard) CheckDelete(path string, walk func(visit func(DeletedFile) error) error) error {
	return walk(func(file DeletedFile) error {
		if file.Folder {
			g.deletes = append(g.deletes, file.Path+"/")
			if filepath.Base(file.Path) == "skipped" {
				return fs.SkipDir
			}
			return nil
		}
		content, err := file.Read(5)
		g.deletes = append(g.deletes, file.Path+"="+string(content))
		if file.Size > 5 != (err != nil) {
			return errors.New("the limit is not kept")
		}
		return g.check(file.Path, content)
	})
}

func (g *nameGuard) check(path string, content []byte) error {
	if strings.HasPrefix(path, "locked/") || strings.Contains(path, "credentials.json") || strings.HasSuffix(path, ".env") || strings.Contains(string(content), "hidden") {
		return errGuarded
	}
	return nil
}

func TestContentGuard(t *testing.T) {
	svc := testService(t)
	ctx := t.Context()
	workspace := svc.Config().WorkspaceDir
	for name, content := range map[string]string{"credentials.json": "{}", ".env": "A=1", "plain.txt": "text", "hidden.txt": "hidden"} {
		if err := os.WriteFile(filepath.Join(workspace, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	guard := &nameGuard{}
	guarded := WithContentGuard(ctx, guard)
	read := func(ctx context.Context, name string) error {
		_, _, textErr := svc.ReadFile(ctx, name)
		data, _, err := svc.ReadFileBytes(ctx, name)
		if errors.Is(err, errGuarded) != errors.Is(textErr, errGuarded) || err != nil && data != nil {
			t.Errorf("%s: ReadFile = %v, ReadFileBytes = %q, %v", name, textErr, data, err)
		}
		return err
	}
	for name, refused := range map[string]bool{"credentials.json": true, ".env": true, "hidden.txt": true, "plain.txt": false} {
		if err := read(guarded, name); errors.Is(err, errGuarded) != refused || !refused && err != nil {
			t.Errorf("read %s = %v", name, err)
		}
		if err := svc.WriteFile(guarded, name, "new", SourceAgent); errors.Is(err, errGuarded) != refused || !refused && err != nil {
			t.Errorf("write %s = %v", name, err)
		}
		// The person at the desktop uses the same service.
		if err := read(ctx, name); err != nil {
			t.Errorf("read %s without a guard = %v", name, err)
		}
		if err := svc.WriteFile(ctx, name, "newer", SourceUser); err != nil {
			t.Errorf("write %s without a guard = %v", name, err)
		}
	}
	if !slices.Contains(guard.reads, ".env=A=1") || !slices.Contains(guard.writes, ".env=A=1") {
		t.Errorf("the guard saw %q and %q", guard.reads, guard.writes)
	}
	if err := svc.WriteFile(guarded, "new/.env", "A=1", SourceAgent); err != nil {
		t.Errorf("a new file = %v", err)
	}
	if runtime.GOOS == "windows" {
		if err := svc.WriteFile(ctx, "locked/a.txt", "text", SourceUser); err != nil {
			t.Fatal(err)
		}
		for _, name := range []string{"credentials.json.", "locked./a.txt"} {
			if data, _, err := svc.ReadFileBytes(guarded, name); err == nil || data != nil {
				t.Errorf("%s, another name for the same file = %q, %v", name, data, err)
			}
		}
	}
}

func TestContentGuardForDeletions(t *testing.T) {
	svc := testService(t)
	ctx := t.Context()
	workspace := svc.Config().WorkspaceDir
	put := func(names ...string) {
		t.Helper()
		for _, name := range names {
			file := filepath.Join(workspace, filepath.FromSlash(name))
			if err := os.MkdirAll(filepath.Dir(file), 0o700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(file, []byte("text"), 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
	there := func(name string) bool {
		_, err := os.Lstat(filepath.Join(workspace, filepath.FromSlash(name)))
		return err == nil
	}
	guard := &nameGuard{}
	guarded := WithContentGuard(ctx, guard)
	installed := AppManifest{ID: "mine", Name: "Mine", Version: "1.0.0", Entry: "index.html"}
	files := map[string]string{"index.html": "<p>app</p>"}
	if err := svc.InstallApp(guarded, installed, files, SourceAgent); err != nil {
		t.Fatal(err)
	}
	put("p/a.txt", "p/deep/.env", "q/.env", "q/a.txt", "r/skipped/.env", "r/long.txt", "Apps/mine/.env")
	if err := os.WriteFile(filepath.Join(workspace, "r", "long.txt"), []byte("longer"), 0o600); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"p", "p/deep", "q/.env"} {
		if err := svc.DeletePath(guarded, name, SourceAgent); !errors.Is(err, errGuarded) || !there(name) {
			t.Errorf("delete %s = %v, still there: %v", name, err, there(name))
		}
	}
	for _, name := range []string{"q/a.txt", "r", "never/there"} {
		if err := svc.DeletePath(guarded, name, SourceAgent); err != nil || there(name) {
			t.Errorf("delete %s = %v, still there: %v", name, err, there(name))
		}
	}
	if !slices.Contains(guard.deletes, "p/a.txt=text") || !slices.Contains(guard.deletes, "r/skipped/") || slices.Contains(guard.deletes, "r/skipped/.env=text") {
		t.Errorf("the guard saw %q", guard.deletes)
	}
	// An app is a folder as well, and a new version replaces all of it.
	if err := svc.InstallApp(guarded, installed, files, SourceAgent); !errors.Is(err, errGuarded) || !there("Apps/mine/.env") {
		t.Errorf("install again = %v", err)
	}
	if err := svc.DeleteApp(guarded, "mine", SourceAgent); !errors.Is(err, errGuarded) || !there("Apps/mine/index.html") {
		t.Errorf("delete the app = %v", err)
	}
	if os.Symlink(filepath.Join(workspace, "q", ".env"), filepath.Join(workspace, "link.txt")) == nil {
		if err := svc.DeletePath(guarded, "link.txt", SourceAgent); err != nil && !strings.Contains(err.Error(), "symlink") || !there("q/.env") {
			t.Errorf("delete a link = %v", err)
		}
	}
	if runtime.GOOS == "windows" {
		if err := svc.DeletePath(guarded, "q/.env.", SourceAgent); err == nil || !there("q/.env") {
			t.Errorf("another name for the same file = %v", err)
		}
	}
	// The person at the desktop uses the same service.
	if err := errors.Join(svc.DeletePath(ctx, "p", SourceUser), svc.DeletePath(ctx, "q/.env", SourceUser), svc.DeleteApp(ctx, "mine", SourceUser)); err != nil || there("p") || there("Apps/mine") {
		t.Errorf("without a guard = %v", err)
	}
}
