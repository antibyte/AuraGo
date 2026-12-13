package server

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/service"
	"aurago/internal/wbapp"
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestWasBasDocumentGrants(t *testing.T) {
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	run := &wasbasRun{dir: t.TempDir()}
	s.Cfg.Agent.AllowFilesystemWrite = true
	s.Cfg.Tools.OfficeDocument.Enabled = true
	s.Cfg.Tools.OfficeWorkbook.Enabled = true
	s.Cfg.Tools.OfficeDocument.ReadOnly = false
	s.Cfg.Tools.OfficeWorkbook.ReadOnly = false
	s.Cfg.Tools.DocumentCreator.Enabled = true
	s.Cfg.Tools.DocumentCreator.Backend = "maroto"
	for _, tc := range []struct{ op, name, input, magic string }{
		{"docx_create", "report.docx", `{"text":"Example"}`, "PK"},
		{"xlsx_create", "report.xlsx", `{"sheets":[{"name":"Sales","rows":[[{"value":"Orders","format":{"bold":true}}]]}]}`, "PK"},
		{"pdf_create", "report.pdf", `{"title":"Test","content":"Stock"}`, "%PDF"},
	} {
		req := wbapp.Request{Op: tc.op, Args: []string{tc.name, tc.input}}
		r := s.wasbasDo(t.Context(), run, req, nil)
		if r.Error != "" {
			t.Errorf("%s: %+v", tc.name, r)
			continue
		}
		out, e := os.ReadFile(filepath.Join(run.dir, "data", tc.name))
		if e != nil || !bytes.HasPrefix(out, []byte(tc.magic)) {
			t.Errorf("bad document %s: %v", tc.name, e)
		}
		if s.wasbasDo(t.Context(), run, req, nil).Error == "" {
			t.Error("duplicate output")
		}
	}
	s.Cfg.Tools.OfficeDocument.ReadOnly = true
	s.Cfg.Tools.OfficeWorkbook.Enabled = false
	s.Cfg.Tools.DocumentCreator.Enabled = false
	s.Cfg.Decisions.Enabled = false
	for _, req := range []wbapp.Request{
		{Op: "docx_create", Args: []string{"blocked.docx", "{}"}},
		{Op: "xlsx_create", Args: []string{"blocked.xlsx", "{}"}},
		{Op: "pdf_create", Args: []string{"blocked.pdf", "{}"}},
		{Op: "decide", Args: []string{"{}"}},
	} {
		if r := s.wasbasDo(t.Context(), run, req, nil); r.Error != "denied" {
			t.Errorf("%s: %+v", req.Op, r)
		}
	}
}
func TestWasBasApplicationProjects(t *testing.T) {
	var examples []struct {
		Title string
		Files []service.File
	}
	if e := json.Unmarshal(wasbasApps, &examples); e != nil || len(examples) != 7 {
		t.Fatal(e)
	}
	for _, sample := range examples {
		t.Run(sample.Title, func(t *testing.T) {
			if _, e := wbapp.Compile(t.Context(), sample.Files); e != nil {
				t.Fatal(e)
			}
			var client []service.File
			for _, f := range sample.Files {
				if !strings.HasPrefix(f.Path, "server/") {
					client = append(client, f)
				}
			}
			p, e := service.Project(client, "")
			if e != nil {
				t.Fatal(e)
			}
			b := service.Build(t.Context(), p, ir.ProfileRelease)
			if !b.OK {
				t.Fatal(b.Diagnostics)
			}
		})
	}
}
