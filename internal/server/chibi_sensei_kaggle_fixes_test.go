package server

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/chibisensei"
	"aurago/internal/config"
	"aurago/internal/kaggle"
)

func newChibiRealKaggleService(t *testing.T, mutate func(*config.KaggleConfig)) *kaggle.Service {
	t.Helper()
	c := config.DefaultKaggleConfig()
	c.Enabled = true
	c.Token = "fixture-token"
	if mutate != nil {
		mutate(&c)
	}
	svc, err := kaggle.NewService(context.Background(), t.TempDir(),
		func() kaggle.Snapshot {
			return kaggle.Snapshot{Config: c, Access: kaggle.Access{Network: true, Write: true}}
		})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { svc.Close() })
	return svc
}

// A11: only a definitive "the project directory is gone" creates a second project.
func TestChibiKaggleProjectExistsOnlyGoneIsFalse(t *testing.T) {
	ctx := context.Background()
	svc := newChibiRealKaggleService(t, nil)
	p, err := svc.CreateProject(ctx, chibisensei.KaggleProjectTitle)
	if err != nil {
		t.Fatal(err)
	}
	if ok, err := chibiKaggleProjectExists(ctx, svc, p.ID); err != nil || !ok {
		t.Fatalf("existing project: %v %v", ok, err)
	}
	// A listing failure that is not "gone" is an error, never "create another one".
	if ok, err := chibiKaggleProjectDirExists(svc, "not-a-project-id"); err == nil || ok {
		t.Fatalf("a failed listing must be an error, got %v %v", ok, err)
	}
	if err := os.RemoveAll(filepath.Join(svc.Root, p.ID)); err != nil {
		t.Fatal(err)
	}
	if ok, err := chibiKaggleProjectExists(ctx, svc, p.ID); err != nil || ok {
		t.Fatalf("removed project directory: %v %v", ok, err)
	}
}

// A10: the real service's size refusals are classified as permanent (this also guards the wording the adapter matches).
func TestChibiClassifyWriteError(t *testing.T) {
	ctx := context.Background()
	svc := newChibiRealKaggleService(t, func(c *config.KaggleConfig) { c.MaxTransferMB = 1 })
	p, err := svc.CreateProject(ctx, chibisensei.KaggleProjectTitle)
	if err != nil {
		t.Fatal(err)
	}
	_, err = svc.WriteFile(ctx, p.ID, "big.bin", bytes.NewReader(make([]byte, 2<<20)), nil)
	if err == nil {
		t.Fatal("a file over the transfer limit was written")
	}
	if got := classifyChibiWriteError(err); !errors.Is(got, chibisensei.ErrKaggleTransferRefused) {
		t.Fatalf("transfer limit error %q is not classified as permanent", err)
	}
	if got := classifyChibiWriteError(errors.New("disk hiccup")); errors.Is(got, chibisensei.ErrKaggleTransferRefused) || errors.Is(got, chibisensei.ErrKaggleRefused) {
		t.Fatal("an unknown error was classified as permanent")
	}
	if got := classifyChibiWriteError(errors.New("project writes are disabled")); !errors.Is(got, chibisensei.ErrKaggleRefused) {
		t.Fatal("disabled project writes must be a permission refusal")
	}
}

// F1: starting a run needs the admin scope; cancel and delete keep the write scope.
func TestChibiSenseiRunStartNeedsAdmin(t *testing.T) {
	s, _, writeToken := chibiAPIFixture(t)
	chibiUseStubKaggle(t, s)
	chibiReadyKaggle(t, s)
	admin := chibiAdminToken(t, s)
	pid := chibiReadyProject(t, s, admin)
	base := "/projects/" + pid
	chibiWant(t, chibiDo(t, s, writeToken, http.MethodPost, base+"/runs/prepare", map[string]any{"preset": "quick"}), http.StatusForbidden, "admin_required")
	chibiWant(t, chibiDo(t, s, writeToken, http.MethodPost, base+"/runs", map[string]any{"plan_token": "x"}), http.StatusForbidden, "admin_required")
	chibiWant(t, chibiDo(t, s, admin, http.MethodPost, base+"/runs/prepare", map[string]any{"preset": "quick"}), http.StatusOK, "")
	// Cancel and delete are not gated by the admin scope: the write token reaches the run lookup.
	chibiWant(t, chibiDo(t, s, writeToken, http.MethodPost, "/runs/"+chibiFakeID+"/cancel", nil), http.StatusNotFound, "run_not_found")
	chibiWant(t, chibiDo(t, s, writeToken, http.MethodPost, "/runs/"+chibiFakeID+"/delete", nil), http.StatusNotFound, "run_not_found")
}

// A12: a failed file removal keeps the database row, so the delete can be tried again.
func TestChibiSenseiRunDeleteKeepsRowWhenFilesStay(t *testing.T) {
	s, _, token := chibiAPIFixture(t)
	chibiUseStubKaggle(t, s)
	pid := chibiNewProject(t, s, token, map[string]any{"name": "Bot", "recipe": "assistant", "profile_id": "qwen35-0p8b"})
	rt, release, err := s.acquireChibiSensei()
	if err != nil {
		t.Fatal(err)
	}
	defer release()
	id := chibiStoredRun(t, rt, pid)
	real := chibiRemoveRunFiles
	t.Cleanup(func() { chibiRemoveRunFiles = real })
	chibiRemoveRunFiles = func(string, string) error { return errors.New("file is in use") }
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/runs/"+id+"/delete", nil), http.StatusInternalServerError, "storage_failed")
	chibiWant(t, chibiDo(t, s, token, http.MethodGet, "/runs/"+id, nil), http.StatusOK, "")
	if _, err := os.Stat(chibisensei.RunDir(rt.dataDir, id)); err != nil {
		t.Fatalf("the run files must stay: %v", err)
	}
	chibiRemoveRunFiles = real
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/runs/"+id+"/delete", nil), http.StatusNoContent, "")
	chibiWant(t, chibiDo(t, s, token, http.MethodGet, "/runs/"+id, nil), http.StatusNotFound, "run_not_found")
}
