package memory

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/config"
)

// recoveryEmbeddingServer is an embedding provider that refuses every request
// while down is set.
func recoveryEmbeddingServer(t *testing.T) (*config.Config, *atomic.Bool) {
	t.Helper()
	down := &atomic.Bool{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if down.Load() {
			// 401 ends the startup check at once and must still be checked again.
			w.WriteHeader(http.StatusUnauthorized)
			io.WriteString(w, `{"error":{"message":"unauthorized"}}`)
			return
		}
		io.WriteString(w, `{"object":"list","data":[{"object":"embedding","index":0,"embedding":[1,0,0]}]}`)
	}))
	t.Cleanup(server.Close)
	cfg := &config.Config{}
	cfg.Directories.VectorDBDir = t.TempDir()
	cfg.Embeddings.Provider = "external"
	cfg.Embeddings.BaseURL = server.URL + "/v1"
	cfg.Embeddings.APIKey = "test"
	cfg.Embeddings.Model = "test-model"
	return cfg, down
}

func openRecoveryVectorDB(t *testing.T, cfg *config.Config, store *SQLiteMemory) *ChromemVectorDB {
	t.Helper()
	cv, err := NewChromemVectorDB(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cv.Close() })
	cv.BindMemoryMetadata(store)
	return cv
}

func waitForRecovery(t *testing.T, what string, done func() bool) {
	t.Helper()
	deadline := time.Now().Add(20 * time.Second)
	for !done() {
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for %s", what)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func setEmbeddingRecoveryPause(t *testing.T, pause time.Duration) {
	t.Helper()
	old := embeddingRecoveryPause
	embeddingRecoveryPause = func(int) time.Duration { return pause }
	t.Cleanup(func() { embeddingRecoveryPause = old })
}

func TestVectorDBSwitchesItselfOnAfterFailedStartupCheck(t *testing.T) {
	setEmbeddingRecoveryPause(t, 10*time.Millisecond)
	cfg, down := recoveryEmbeddingServer(t)
	store := openPrivacyJobsStore(t, filepath.Join(t.TempDir(), "memory.db"))

	first := openRecoveryVectorDB(t, cfg, store)
	waitForRecovery(t, "first start", first.IsReady)
	ids, err := first.StoreDocument("Garage", "The garage door code is kept in the vault.")
	if err != nil || len(ids) != 1 {
		t.Fatalf("store ids=%v err=%v", ids, err)
	}
	if err := first.Close(); err != nil {
		t.Fatal(err)
	}

	down.Store(true)
	cv := openRecoveryVectorDB(t, cfg, store)
	var hookRuns atomic.Int32
	cv.OnRecovered(func() { hookRuns.Add(1) })
	waitForRecovery(t, "failed startup check", cv.IsReady)
	if !cv.IsDisabled() || !cv.RecoveryPending() || hookRuns.Load() != 0 {
		t.Fatalf("disabled=%v pending=%v hooks=%d", cv.IsDisabled(), cv.RecoveryPending(), hookRuns.Load())
	}

	down.Store(false)
	waitForRecovery(t, "recovery", func() bool { return !cv.IsDisabled() && hookRuns.Load() > 0 })
	_, found, err := cv.SearchMemoriesOnly("garage door", 5)
	if err != nil || len(found) != 1 || found[0] != ids[0] {
		t.Fatalf("search after recovery ids=%v err=%v", found, err)
	}
	var lateRuns atomic.Int32
	cv.OnRecovered(func() { lateRuns.Add(1) })
	waitForRecovery(t, "late hook", func() bool { return lateRuns.Load() == 1 })
	if err := cv.Close(); err != nil {
		t.Fatal(err)
	}
	if hookRuns.Load() != 1 || lateRuns.Load() != 1 {
		t.Fatalf("hook runs=%d late=%d", hookRuns.Load(), lateRuns.Load())
	}
}

func TestVectorDBCloseEndsRecoveryPause(t *testing.T) {
	setEmbeddingRecoveryPause(t, time.Hour)
	cfg, down := recoveryEmbeddingServer(t)
	down.Store(true)
	cv := openRecoveryVectorDB(t, cfg, openPrivacyJobsStore(t, filepath.Join(t.TempDir(), "memory.db")))
	var hookRuns atomic.Int32
	cv.OnRecovered(func() { hookRuns.Add(1) })
	waitForRecovery(t, "failed startup check", cv.IsReady)

	start := time.Now()
	if err := cv.Close(); err != nil {
		t.Fatal(err)
	}
	if elapsed := time.Since(start); elapsed > 5*time.Second {
		t.Fatalf("Close took %s during the recovery pause", elapsed)
	}
	down.Store(false)
	if !cv.IsDisabled() || cv.IsReady() || hookRuns.Load() != 0 {
		t.Fatalf("closed store switched on: disabled=%v ready=%v hooks=%d", cv.IsDisabled(), cv.IsReady(), hookRuns.Load())
	}
}
