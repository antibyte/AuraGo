package server

import (
	"bytes"
	"context"
	"errors"
	"io/fs"
	"net/http"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/storymaker/render"
)

// storymakerProjectFolderExists looks for the folder of a project below the desktop workspace.
func storymakerProjectFolderExists(t *testing.T, s *Server, id string) bool {
	t.Helper()
	found := false
	err := filepath.WalkDir(s.ConfigSnapshot().VirtualDesktop.WorkspaceDir, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() && d.Name() == id {
			found = true
			return fs.SkipAll
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return found
}

// A delete that cannot stop a job in time is refused and keeps the folder; the retry after the job
// ended removes it for good.
func TestStorymakerDeleteIsRefusedWhileAJobRunsAndFinalAfterwards(t *testing.T) {
	old := storymakerDeleteWait
	storymakerDeleteWait = 100 * time.Millisecond
	t.Cleanup(func() { storymakerDeleteWait = old })

	s, _, writeToken := storymakerAPIFixture(t)
	p := createStorymakerProject(t, s, writeToken)
	id := p.Project.ID
	rt, err := s.storymakerRuntime()
	if err != nil {
		t.Fatal(err)
	}
	started, release := make(chan struct{}), make(chan struct{})
	slow, err := render.NewManager(render.ManagerOptions{
		Dir:     t.TempDir(),
		Kinds:   []string{render.KindNarrate, render.KindMusic},
		Workers: 1,
		Run: func(ctx context.Context, _ render.Job, _ any, _ *render.Handle) (render.Output, error) {
			close(started)
			<-release // ignores the cancel until the test lets go
			return render.Output{}, ctx.Err()
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	var once sync.Once
	letGo := func() { once.Do(func() { close(release) }) }
	t.Cleanup(func() { letGo(); slow.Close() })
	rt.narrate.Close()
	rt.narrate = slow
	if _, _, err := rt.enqueueGated(slow, render.EnqueueRequest{ProjectID: id, Kind: render.KindNarrate, Payload: storymakerNarratePayload{ProjectID: id}}); err != nil {
		t.Fatal(err)
	}
	<-started

	w := storymakerRequest(s, writeToken, http.MethodDelete, "/projects/"+id, nil, nil)
	if w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), "project_busy") {
		t.Fatalf("delete with a running job = %d %s", w.Code, w.Body.String())
	}
	if !storymakerProjectFolderExists(t, s, id) {
		t.Fatal("a refused delete removed the folder")
	}
	// The refused delete lifted its mark, so the project can still be used.
	rt.gate.Lock()
	marked := rt.isDeletingLocked(id)
	rt.gate.Unlock()
	if marked {
		t.Fatal("a refused delete left the project marked")
	}

	letGo()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	if err := slow.WaitProject(ctx, id); err != nil {
		t.Fatal(err)
	}
	if w := storymakerRequest(s, writeToken, http.MethodDelete, "/projects/"+id, nil, nil); w.Code != http.StatusNoContent {
		t.Fatalf("retry = %d %s", w.Code, w.Body.String())
	}
	if storymakerProjectFolderExists(t, s, id) {
		t.Fatal("the folder is still there after the delete")
	}
	// The id stays marked: a late enqueue cannot bring the project back.
	if _, _, err := rt.enqueueGated(slow, render.EnqueueRequest{ProjectID: id, Kind: render.KindNarrate}); !errors.Is(err, errStorymakerProjectDeleting) {
		t.Fatalf("enqueue after the delete = %v", err)
	}
	if storymakerProjectFolderExists(t, s, id) {
		t.Fatal("the folder came back")
	}
}

// A project whose delete has started takes no new job.
func TestStorymakerMarkedProjectRefusesNewJobs(t *testing.T) {
	s, _, writeToken := storymakerAPIFixture(t)
	p := createStorymakerProject(t, s, writeToken)
	id := p.Project.ID
	rt, err := s.storymakerRuntime()
	if err != nil {
		t.Fatal(err)
	}
	if !rt.markDeleting(id) {
		t.Fatal("the first delete could not mark the project")
	}
	if w := storymakerRequest(s, writeToken, http.MethodDelete, "/projects/"+id, nil, nil); w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), "project_deleting") {
		t.Fatalf("second delete = %d %s", w.Code, w.Body.String())
	}
	if _, _, err := rt.enqueueGated(rt.narrate, render.EnqueueRequest{ProjectID: id, Kind: render.KindNarrate}); !errors.Is(err, errStorymakerProjectDeleting) {
		t.Fatalf("enqueueGated = %v", err)
	}
	w := storymakerRequest(s, writeToken, http.MethodPost, "/projects/"+id+"/make-silent", bytes.NewReader(nil), map[string]string{"If-Match": p.ETag})
	if w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), "project_deleting") {
		t.Fatalf("make-silent = %d %s", w.Code, w.Body.String())
	}
}
