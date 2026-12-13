package server

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/service"
	"aurago/internal/wbapp"
)

func TestWasBasApplicationProjects(t *testing.T) {
	examples, err := wasbasApplications()
	if err != nil || len(examples) != 10 {
		t.Fatalf("got %d application examples, error %v", len(examples), err)
	}
	ids := map[string]bool{}
	imports := map[string]bool{}
	for _, sample := range examples {
		if sample.Title == "" || sample.ID == "" || ids[sample.ID] {
			t.Fatalf("invalid example %q (%q)", sample.ID, sample.Title)
		}
		ids[sample.ID] = true
		for _, f := range sample.Files {
			if strings.HasSuffix(f.Path, ".bas") {
				if strings.Count(f.Text, "\n") > 300 {
					t.Errorf("%s: %s exceeds gallery limit", sample.ID, f.Path)
				}
			}
		}
		t.Run(sample.Title, func(t *testing.T) {
			app, e := wbapp.Compile(t.Context(), sample.Files)
			if e != nil {
				t.Fatal(e)
			}
			for _, action := range app.Actions {
				module, err := ir.DecodeImage(action.Image)
				if err != nil {
					t.Fatal(err)
				}
				for _, h := range module.Hosts {
					imports[h.FullName()] = true
				}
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
			for _, profile := range []ir.Profile{ir.ProfileIDERun, ir.ProfileRelease} {
				b := service.Build(t.Context(), p, profile)
				for _, name := range b.Imports {
					imports[name] = true
				}
				if !b.OK || len(b.Diagnostics) != 0 {
					t.Fatalf("%v: %+v", profile, b.Diagnostics)
				}
			}
		})
	}
	for _, command := range host.Services {
		if !imports["wb_host."+command.Name] {
			t.Errorf("no demo for %s", command.Basic)
		}
	}
}
