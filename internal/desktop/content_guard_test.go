package desktop

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
)

type nameGuard struct{ reads, writes []string }

var errGuarded = errors.New("guarded")

func (g *nameGuard) CheckRead(path string, content []byte) error {
	g.reads = append(g.reads, path+"="+string(content))
	return g.check(path, content)
}

func (g *nameGuard) CheckReplace(path string, content []byte) error {
	g.writes = append(g.writes, path+"="+string(content))
	return g.check(path, content)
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
