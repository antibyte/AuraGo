package server

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/decisions"
	"aurago/internal/wbapp"
)

func TestWasBasDecisionsErrors(t *testing.T) {
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Cfg.Decisions.Enabled = true
	fake := &fakeDecisions{status: decisions.Status{Enabled: true, Ready: true}, err: errors.New("private provider details")}
	s.Decisions = fake
	run := &wasbasRun{dir: t.TempDir()}
	ask := func(kind string) wbapp.Reply {
		input := `{"state":{"temperature":16},"questions":[{"id":"coat","type":"` + kind + `","options":[{"id":"light","label":"Light coat","value":1},{"id":"warm","label":"Warm coat","value":2}]}]}`
		return s.wasbasDo(t.Context(), run, wbapp.Request{Op: "decide", Args: []string{input}}, nil)
	}
	if r := ask("choice"); r.Error != "invalid_input" || r.Value != "" || fake.calls != 0 {
		t.Errorf("invalid choice: %+v, provider calls = %d", r, fake.calls)
	}
	if r := ask("score"); r.Error != "provider_failed" || r.Value != "" || fake.calls != 1 {
		t.Errorf("valid score: %+v, provider calls = %d", r, fake.calls)
	}
}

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
