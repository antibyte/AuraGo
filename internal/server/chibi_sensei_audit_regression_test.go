package server

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"aurago/internal/chibisensei"
	"aurago/internal/config"
	"aurago/internal/security"
)

func TestChibiSenseiDisablePolicy(t *testing.T) {
	s, token, fake, rt, pid := chibiTestFixture(t, true)
	run := chibiSucceededTestRun(t, rt, pid, "qwen35-0p8b", false, 0)
	other := chibiSucceededTestRun(t, rt, pid, "qwen35-0p8b", false, 0)
	stop := chibiHoldTwo(t, s, token, fake, rt, run, other)
	defer stop()
	work, local := rt.work, rt.local
	cfg := *s.ConfigSnapshot()
	cfg.ChibiSensei.Runtime.Enabled = false
	s.replaceConfigSnapshot(&cfg)
	if local.Err() == nil || work.Err() != nil {
		t.Fatal("local disable must cancel chat and installs only")
	}
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/runtime/stop", nil), http.StatusOK, "")
	if fake.Stopped() < 2 {
		t.Fatal("models still running")
	}
	disabled := cfg
	disabled.ChibiSensei.Enabled = false
	s.replaceConfigSnapshot(&disabled)
	if work.Err() == nil {
		t.Fatal("worker context survived disable")
	}
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/runtime/stop", nil), http.StatusOK, "")
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/jobs/"+chibiFakeID+"/cancel", nil), http.StatusNotFound, "job_not_found")
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/runs/"+chibiFakeID+"/cancel", nil), http.StatusNotFound, "run_not_found")
	restored := cfg
	restored.ChibiSensei.Runtime.Enabled = true
	s.replaceConfigSnapshot(&restored)
	if rt.work.Err() != nil || rt.local.Err() != nil || local.Err() == nil || work.Err() == nil {
		t.Fatal("wrong context after enable")
	}
}

func TestChibiSenseiDeleteProjectTransaction(t *testing.T) {
	s, _, token := chibiAPIFixture(t)
	chibiUseStubKaggle(t, s)
	pid := chibiNewProject(t, s, token, map[string]any{"name": "Bot", "recipe": "assistant", "profile_id": "qwen35-0p8b"})
	rt, release, err := s.acquireChibiSensei()
	if err != nil {
		t.Fatal(err)
	}
	defer release()
	id := chibiStoredRun(t, rt, pid)
	ctx := context.Background()
	if _, err := rt.store.SetArchived(ctx, pid, true); err != nil {
		t.Fatal(err)
	}
	remove := chibiRemoveRunFiles
	defer func() { chibiRemoveRunFiles = remove }()
	restored := make(chan error, 1)
	chibiRemoveRunFiles = func(dir, run string) error {
		if run != id || dir != rt.dataDir {
			t.Fatal("unexpected target")
		}
		if rt.modelMu.TryRLock() {
			rt.modelMu.RUnlock()
			t.Fatal("chat admitted while deleting")
		}
		go func() { _, err := rt.store.SetArchived(ctx, pid, false); restored <- err }()
		select {
		case <-restored:
			t.Fatal("restore interleaved with removal")
		case <-time.After(50 * time.Millisecond):
		}
		return remove(dir, run)
	}
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/projects/"+pid+"/delete", map[string]any{"confirm_name": "Bot"}), http.StatusNoContent, "")
	if err := <-restored; !errors.Is(err, chibisensei.ErrNotFound) {
		t.Fatalf("restore=%v", err)
	}
}

func TestChibiSenseiDataDirRoundTrip(t *testing.T) {
	s, _, _ := chibiAPIFixture(t)
	a := s.ConfigSnapshot()
	old, release, err := s.acquireChibiSensei()
	if err != nil {
		t.Fatal(err)
	}
	defer release()
	b := *a
	b.Directories.DataDir = filepath.Join(t.TempDir(), "B")
	s.replaceConfigSnapshot(&b)
	select {
	case <-old.retiring:
	default:
		t.Fatal("reload did not retire A")
	}
	_, releaseB, err := s.acquireChibiSensei()
	if err != nil {
		t.Fatal(err)
	}
	releaseB()
	s.replaceConfigSnapshot(a)
	ready := make(chan error, 1)
	go func() {
		_, closeA, err := s.acquireChibiSensei()
		if err == nil {
			closeA()
		}
		ready <- err
	}()
	select {
	case err := <-ready:
		t.Fatalf("A reopened before old lease drained: %v", err)
	case <-time.After(50 * time.Millisecond):
	}
	release()
	select {
	case err := <-ready:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("A stayed blocked")
	}
}

type delayedChibiDriver struct {
	*chibiStubKaggle
	entered, finish chan struct{}
}

func (d delayedChibiDriver) Account(ctx context.Context) (string, error) {
	close(d.entered)
	<-d.finish
	return d.chibiStubKaggle.Account(ctx)
}

func TestChibiSenseiPreflightInvalidationDuringRead(t *testing.T) {
	var cache chibiKaggleReads
	drv := delayedChibiDriver{newChibiStubKaggle(), make(chan struct{}), make(chan struct{})}
	read := make(chan chibiKaggleRead, 1)
	go func() { read <- cache.get(context.Background(), "a", false, time.Now(), drv) }()
	<-drv.entered
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Millisecond)
	defer cancel()
	done := make(chan struct{})
	go func() { cache.get(ctx, "a", false, time.Now(), drv); cache.invalidate(); close(done) }()
	select {
	case <-done:
	case <-time.After(time.Second):
		close(drv.finish)
		t.Fatal("cache lock held during I/O")
	}
	close(drv.finish)
	if v := <-read; !v.At.IsZero() || cache.key != "" {
		t.Fatal("obsolete response repopulated cache")
	}
}

func TestChibiSenseiPreviewReadScopeAndRevocation(t *testing.T) {
	s, _, _ := chibiAPIFixture(t)
	token, meta, err := s.TokenManager.Create("preview", []string{desktopScopeRead}, nil)
	if err != nil {
		t.Fatal(err)
	}
	base := chibiSenseiAPIBase + "/projects/" + chibiFakeID
	for _, suffix := range []string{"/imports/preview", "/imports", "/imports/preview/extra", "/rows", "/other/imports/preview"} {
		path := base + suffix
		req := httptest.NewRequest(http.MethodPost, path, nil)
		want := suffix == "/imports/preview"
		if validRouteBearer(s, token, path, http.MethodPost) != want || (desktopRequestOperation(req) == desktopRead) != want {
			t.Errorf("scope: %s", path)
		}
	}
	req := httptest.NewRequest(http.MethodGet, base+"/events", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	if !chibiStreamAllowed(s, req) {
		t.Fatal("read token refused")
	}
	if err := s.TokenManager.Delete(meta.ID); err != nil {
		t.Fatal(err)
	}
	if chibiStreamAllowed(s, req) {
		t.Fatal("deleted token retained stream access")
	}
}

func TestChibiSenseiInstallStorageBudget(t *testing.T) {
	s, _, _, _, _ := chibiTestFixture(t, false)
	saved := chibiFilesSize
	defer func() { chibiFilesSize = saved }()
	chibiFilesSize = func(string) int64 { return int64(s.ConfigSnapshot().ChibiSensei.Storage.MaxGB)<<30 - 1 }
	chibiWant(t, chibiDo(t, s, chibiAdminToken(t, s), http.MethodPost, "/runtime/install", nil), http.StatusConflict, "storage_full")
}

func TestChibiSenseiGeneratorChecksCredentials(t *testing.T) {
	s, _, _ := chibiAPIFixture(t)
	cfg := *s.ConfigSnapshot()
	cfg.ChibiSensei.Generator.Model = "model"
	if ok, _ := s.chibiGeneratorStatus(&cfg); ok {
		t.Fatal("model alone enabled generator")
	}
	cfg.ChibiSensei.Generator.Provider = "remote"
	cfg.Providers = []config.ProviderEntry{{ID: "remote", Type: "openai", Model: "model"}}
	if ok, _ := s.chibiGeneratorStatus(&cfg); ok {
		t.Fatal("missing hosted credential accepted")
	}
	cfg.Providers[0].Type = "ollama"
	if ok, _ := s.chibiGeneratorStatus(&cfg); !ok {
		t.Fatal("local provider requires a key")
	}
	const key = "transient-chibi-credential-fixture"
	cfg.Providers[0].Type = "openai"
	cfg.Providers[0].APIKey = key
	route, err := s.chibiGeneratorRoute(&cfg)
	if err != nil {
		t.Fatal(err)
	}
	if security.Scrub(key) == key {
		t.Error("route credential not covered")
	}
	route.release()
	if security.Scrub(key) != key {
		t.Error("route credential persisted")
	}
}
