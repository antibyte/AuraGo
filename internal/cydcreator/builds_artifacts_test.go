package cydcreator

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A failed artefact store only changes a succeeded build, and its cause (host
// paths) stays out of the diagnostics.
func TestBuildKeepsItsResultWhenArtefactsCannotBeStored(t *testing.T) {
	cases := []struct {
		name, status, code string
		note, cancel       bool
		exit               int
		log                string
	}{
		{name: "succeeded", status: BuildFailed, code: CodeBuildFailed, note: true},
		{name: "flash budget", status: BuildFailed, code: CodeFlashBudgetExceeded, note: true, exit: BuildExitFlashExceeded},
		{name: "generator error", status: BuildFailed, code: CodeGeneratorError, note: true, exit: BuildExitCompileError,
			log: "src/generated/ui.cpp:1:1: error: boom\n"},
		{name: "cancelled", status: BuildCancelled, code: CodeBuildCancelled, cancel: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			env := newTestService(t)
			ctx := context.Background()
			started := make(chan struct{})
			env.builder.build = func(ctx context.Context, req BuildRequest, _ func(string)) (BuildOutput, error) {
				if tc.cancel {
					close(started)
					<-ctx.Done()
					return BuildOutput{}, ctx.Err()
				}
				out := successOutput(req)
				out.ExitCode, out.Log = tc.exit, tc.log
				return out, nil
			}
			p := env.createProject(t, "Broken store")
			// A regular file where the artefact directory has to be.
			if err := os.RemoveAll(env.svc.artifactsDir); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(env.svc.artifactsDir, []byte("x"), 0o600); err != nil {
				t.Fatal(err)
			}
			b, err := env.svc.StartBuild(ctx, p.ID, BuildOptions{})
			if err != nil {
				t.Fatal(err)
			}
			if tc.cancel {
				waitClosed(t, started, "the build")
				if err := env.svc.CancelBuild(ctx, b.ID); err != nil {
					t.Fatal(err)
				}
			}
			done := waitBuild(t, env.svc, b.ID)
			if done.Status != tc.status || done.ErrorCode != tc.code || len(done.Artifacts) != 0 {
				t.Fatalf("build = %s %s artefacts=%v, want %s %s", done.Status, done.ErrorCode, done.Artifacts, tc.status, tc.code)
			}
			notes := 0
			for _, d := range done.Diagnostics {
				if d.Message == artifactsNotStoredNote {
					notes++
				}
				text := filepath.ToSlash(d.File + " " + d.Message)
				if strings.Contains(text, filepath.ToSlash(env.dir)) || strings.Contains(text, "artifacts/") {
					t.Fatalf("diagnostic names a host path: %+v", d)
				}
			}
			if want := map[bool]int{true: 1}[tc.note]; notes != want {
				t.Fatalf("notes = %d, want %d: %+v", notes, want, done.Diagnostics)
			}
		})
	}
}
