package server

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/kaggle"
	"aurago/internal/notebooks"
)

func TestKaggleFailureStatuses(t *testing.T) {
	missingFile := &os.PathError{Op: "open", Path: "C:\\host\\file", Err: os.ErrNotExist}
	for _, tc := range []struct {
		err     error
		status  int
		message string
	}{
		{sql.ErrNoRows, http.StatusNotFound, "job not found"},
		{fmt.Errorf("read job: %w", sql.ErrNoRows), http.StatusNotFound, "job not found"},
		{missingFile, http.StatusNotFound, "file not found"},
		{fmt.Errorf("load: %w", missingFile), http.StatusNotFound, "file not found"},
		{fmt.Errorf("files: %w", kaggle.ErrProjectNotFound), http.StatusNotFound, "project not found"},
		{notebooks.ErrConflict, http.StatusConflict, notebooks.ErrConflict.Error()},
		{fmt.Errorf("copy: %w", &http.MaxBytesError{Limit: 1}), http.StatusRequestEntityTooLarge, "file exceeds the configured transfer limit"},
		{errors.New("invalid project ID"), http.StatusBadRequest, "invalid project ID"},
	} {
		w := httptest.NewRecorder()
		kaggleFailure(w, tc.err)
		var body map[string]string
		if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil || w.Code != tc.status || body["error"] != tc.message {
			t.Errorf("%v: %d %s", tc.err, w.Code, w.Body)
		}
	}
}

func TestKaggleMissingResourcesAndOversizedBodies(t *testing.T) {
	s, _, write := testDesktopPermissionServer(t)
	s.Cfg.Directories.DataDir = t.TempDir()
	s.Cfg.VirtualDesktop.Enabled = true
	s.Cfg.Kaggle = config.DefaultKaggleConfig()
	s.Cfg.Kaggle.Enabled = true
	s.Cfg.Agent.AllowFilesystemWrite = true
	b, err := s.ensureKaggleServices()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.closeKaggleServices)
	project, err := b.Platform.CreateProject(context.Background(), "Missing")
	if err != nil {
		t.Fatal(err)
	}
	none := strings.Repeat("0", 32)
	for _, tc := range []struct {
		method, path, body string
		status             int
		message            string
	}{
		{"POST", "jobs/" + none + "/cancel", "", 404, "job not found"},
		{"GET", "projects/" + none + "/files", "", 404, "project not found"},
		{"GET", "projects/" + project.ID + "/files/gone.txt", "", 404, "file not found"},
		{"GET", "projects/" + project.ID + "/notebooks/gone.ipynb", "", 404, "file not found"},
		{"POST", "projects", `{"title":"` + strings.Repeat("x", 20<<20) + `"}`, 413, "request is too large"},
		{"POST", "projects", `{"title":"ok"}` + strings.Repeat(" ", 20<<20), 413, "request is too large"},
	} {
		r := httptest.NewRequest(tc.method, "/api/kaggle/"+tc.path, strings.NewReader(tc.body))
		r.Header.Set("Authorization", "Bearer "+write)
		if tc.method == "GET" {
			// The write token carries no read scope; an unauthenticated browser owner does.
			r.Header.Del("Authorization")
			s.Cfg.Auth.Enabled = false
		}
		w := httptest.NewRecorder()
		s.handleKaggle(w, r)
		if w.Code != tc.status || !strings.Contains(w.Body.String(), `"`+tc.message+`"`) {
			t.Errorf("%s %s: %d %.200s", tc.method, tc.path, w.Code, w.Body)
		}
	}
}
