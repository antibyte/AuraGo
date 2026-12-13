package server

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"aurago/internal/chibisensei"
	"aurago/internal/config"
)

func TestKaggleDeleteLocalFile(t *testing.T) {
	s, read, write := testDesktopPermissionServer(t)
	s.Cfg.Directories.DataDir = t.TempDir()
	s.Cfg.VirtualDesktop.Enabled = true
	s.Cfg.Agent.AllowFilesystemWrite = true
	s.Cfg.Kaggle = config.DefaultKaggleConfig()
	s.Cfg.Kaggle.Enabled = true
	s.Cfg.Kaggle.ReadOnly = false
	b, err := s.ensureKaggleServices()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.closeKaggleServices)
	ctx := context.Background()
	seed := func(title string) (string, string) {
		p, err := b.Platform.CreateProject(ctx, title)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := b.Platform.WriteFile(ctx, p.ID, "a.txt", strings.NewReader("one"), nil); err != nil {
			t.Fatal(err)
		}
		files, err := b.Platform.Files(p.ID)
		if err != nil || len(files) != 1 {
			t.Fatal(err, files)
		}
		return p.ID, `"` + files[0].Stamp + `"`
	}
	remove := func(id, tag, token string, want int) {
		t.Helper()
		req := httptest.NewRequest(http.MethodDelete, "/api/kaggle/projects/"+id+"/files/a.txt", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("If-Match", tag)
		rec := httptest.NewRecorder()
		s.handleKaggle(rec, req)
		if rec.Code != want {
			t.Errorf("got %d, want %d: %s", rec.Code, want, rec.Body.String())
		}
	}
	reserved, tag := seed(chibisensei.KaggleProjectTitle)
	remove(reserved, tag, write, 403)
	id, tag := seed("test")
	remove(id, tag, read, 403)
	remove(id, "", write, 428)
	remove(id, `"older"`, write, 409)
	s.Cfg.Kaggle.ReadOnly = true
	remove(id, tag, write, 403)
	s.Cfg.Kaggle.ReadOnly = false
	remove(id, tag, write, 200)
	if files, err := b.Platform.Files(id); err != nil || len(files) != 0 {
		t.Error(files, err)
	}
	remove(id, tag, write, 409)
}
