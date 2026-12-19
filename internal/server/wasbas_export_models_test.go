package server

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/wasbas/models"
	"aurago/internal/wasbas/service"
	"aurago/internal/wbapp"
)

func TestWasBasExportModels(t *testing.T) {
	// The catalogue is swapped for the whole test: no t.Parallel here.
	needle := bytes.Repeat([]byte("needle-model-bytes"), 4)
	whistle := bytes.Repeat([]byte("whistle"), 5)
	pins := map[string]models.Model{
		"needle3": {Name: "needle3", Size: int64(len(needle)), SHA256: wbapp.Digest(needle)},
		"whistle": {Name: "whistle", Size: int64(len(whistle)), SHA256: wbapp.Digest(whistle)},
	}
	old := wbapp.ModelLookup
	wbapp.ModelLookup = func(name string) (models.Model, bool) { m, ok := pins[name]; return m, ok }
	t.Cleanup(func() { wbapp.ModelLookup = old })

	s := wasbasInstallServer(t)
	dir := t.TempDir()
	s.Cfg.Directories.DataDir = dir
	binary := []byte("fixture only")
	cache := filepath.Join(dir, "wasbas-runtimes", "fixture")
	if e := os.MkdirAll(cache, 0700); e != nil {
		t.Fatal(e)
	}
	name := "wasbas-server_windows_amd64.exe"
	if e := os.WriteFile(filepath.Join(cache, name), binary, 0600); e != nil {
		t.Fatal(e)
	}
	t.Setenv("WASBAS_RUNTIME_PINS", "fixture,windows_amd64="+wbapp.Digest(binary))
	mux := http.NewServeMux()
	registerWasBasRoutes(mux, s)

	files, _ := json.Marshal([]service.File{
		{Path: "wasbas.json", Text: `{"entry":"src/main.bas","backend":{"actions":{"score":{"function":"AddScore","fields":{"points":"number"}}}}}`},
		{Path: "src/main.bas", Text: "Print 42\n"},
		{Path: "server/api.bas", Text: "Function AddScore(payload As String) As String\n Return \"{}\"\nEnd Function\n"},
	})
	page := func(mode string, list ...string) []byte {
		var entries []map[string]any
		for _, n := range list {
			entries = append(entries, map[string]any{"name": n, "size": pins[n].Size, "sha256": pins[n].SHA256, "mode": mode})
		}
		raw, _ := json.Marshal(map[string]any{"backend": true, "native": false, "assets": map[string]any{}, "models": entries})
		return []byte(`<script type="application/json" id="package">` + string(raw) + `</script>`)
	}
	post := func(page []byte, modelsPart string) *httptest.ResponseRecorder {
		t.Helper()
		var body bytes.Buffer
		mw := multipart.NewWriter(&body)
		for _, p := range []struct {
			name string
			data []byte
		}{{"files", files}, {"page", page}} {
			fw, _ := mw.CreateFormField(p.name)
			fw.Write(p.data)
		}
		if modelsPart != "" {
			fw, _ := mw.CreateFormField("models")
			fw.Write([]byte(modelsPart))
		}
		mw.Close()
		req := httptest.NewRequest("POST", "/api/wasbas/export?target=windows_amd64", &body)
		req.Header.Set("Content-Type", mw.FormDataContentType())
		req.Header.Set("Origin", "http://example.com")
		rr := httptest.NewRecorder()
		mux.ServeHTTP(rr, req)
		return rr
	}
	opened := 0
	s.wasbasExportModel = func(n string) ([]byte, error) {
		opened++
		switch n {
		case "needle3":
			return needle, nil
		case "whistle":
			return whistle, nil
		}
		return nil, errors.New("unknown")
	}
	errName := func(rr *httptest.ResponseRecorder) (string, string) {
		var b struct{ Error, Name string }
		json.Unmarshal(rr.Body.Bytes(), &b)
		return b.Error, b.Name
	}

	t.Run("packs the model", func(t *testing.T) {
		rr := post(page("host", "needle3"), `["needle3"]`)
		if rr.Code != 200 {
			t.Fatalf("got %d: %.200s", rr.Code, rr.Body.String())
		}
		z, e := zip.NewReader(bytes.NewReader(rr.Body.Bytes()), int64(rr.Body.Len()))
		if e != nil || len(z.File) != 2 || z.File[1].Name != "app.wbpack" {
			t.Fatal("transport", e)
		}
		rf, _ := z.File[1].Open()
		pack, _ := io.ReadAll(rf)
		rf.Close()
		app, e := wbapp.LoadPackage(pack, rr.Header().Get("X-WasBas-SHA256"))
		if e != nil || !bytes.Equal(app.Models["needle3"], needle) || len(app.Models) != 1 {
			t.Fatal("model not in the package", e)
		}
	})
	t.Run("an archive over the limit is 413 and names size and limit", func(t *testing.T) {
		keep := wasbasExportArchiveLimit
		wasbasExportArchiveLimit = 64
		defer func() { wasbasExportArchiveLimit = keep }()
		rr := post(page("host", "needle3"), `["needle3"]`)
		var b struct{ Error, Message string }
		json.Unmarshal(rr.Body.Bytes(), &b)
		if rr.Code != 413 || b.Error != "package_too_large" || !strings.HasPrefix(b.Message, "package too large: ") || !strings.HasSuffix(b.Message, ", the limit is 64 bytes") {
			t.Fatalf("got %d %s", rr.Code, rr.Body.String())
		}
	})
	t.Run("two models keep the order of the list", func(t *testing.T) {
		rr := post(page("host", "needle3", "whistle"), `["whistle","needle3"]`)
		if rr.Code != 200 {
			t.Fatalf("got %d: %.200s", rr.Code, rr.Body.String())
		}
	})
	t.Run("no models part still exports", func(t *testing.T) {
		if rr := post(page("remote", "needle3"), ""); rr.Code != 200 {
			t.Fatalf("got %d", rr.Code)
		}
	})
	t.Run("missing model is 409 with the name", func(t *testing.T) {
		keep := s.wasbasExportModel
		s.wasbasExportModel = func(string) ([]byte, error) { return nil, errWasBasModelMissing }
		defer func() { s.wasbasExportModel = keep }()
		rr := post(page("host", "needle3"), `["needle3"]`)
		if code, n := errName(rr); rr.Code != 409 || code != "model_missing" || n != "needle3" {
			t.Fatalf("got %d %s", rr.Code, rr.Body.String())
		}
	})
	t.Run("wrong size or bytes count as missing", func(t *testing.T) {
		keep := s.wasbasExportModel
		defer func() { s.wasbasExportModel = keep }()
		for _, bad := range [][]byte{needle[:len(needle)-1], bytes.Repeat([]byte("x"), len(needle))} {
			s.wasbasExportModel = func(string) ([]byte, error) { return bad, nil }
			if rr := post(page("host", "needle3"), `["needle3"]`); rr.Code != 409 {
				t.Fatalf("got %d", rr.Code)
			}
		}
	})
	t.Run("store without the file is 409", func(t *testing.T) {
		keep := s.wasbasExportModel
		s.wasbasExportModel = nil
		defer func() { s.wasbasExportModel = keep }()
		if rr := post(page("host", "needle3"), `["needle3"]`); rr.Code != 409 {
			t.Fatalf("got %d: %s", rr.Code, rr.Body.String())
		}
	})
	t.Run("bad lists are 400 before any model is read", func(t *testing.T) {
		opened = 0
		for _, list := range []string{`["x"]`, `["needle3","needle3"]`, `[]`, `not json`, `{"a":1}`, `["../needle3"]`,
			`["needle3","whistle","a","b"]`, `["needle3"` + string(bytes.Repeat([]byte(" "), 300)) + `]`} {
			rr := post(page("host", "needle3"), list)
			if code, _ := errName(rr); rr.Code != 400 || code != "invalid_models" {
				t.Fatalf("%.30q: got %d %s", list, rr.Code, rr.Body.String())
			}
		}
		if opened != 0 {
			t.Fatal("a model was read for a rejected list")
		}
	})
}
