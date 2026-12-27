package memory

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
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

func TestVectorDBEnableEmbeddingsReplacesAFailedProvider(t *testing.T) {
	setEmbeddingRecoveryPause(t, 5*time.Millisecond)
	var down atomic.Bool
	var requestsA atomic.Int32
	down.Store(true)
	provider := func(model, vector string, serve func(http.ResponseWriter) bool) *config.Config {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			if serve != nil && !serve(w) {
				return
			}
			io.WriteString(w, `{"object":"list","data":[{"object":"embedding","index":0,"embedding":`+vector+`}]}`)
		}))
		t.Cleanup(server.Close)
		cfg := &config.Config{}
		cfg.Directories.VectorDBDir = t.TempDir()
		cfg.Embeddings.Provider = "external"
		cfg.Embeddings.BaseURL = server.URL + "/v1"
		cfg.Embeddings.APIKey = "test"
		cfg.Embeddings.Model = model
		return cfg
	}
	cfgA := provider("model-a", "[1,0,0]", func(w http.ResponseWriter) bool {
		requestsA.Add(1)
		if down.Load() {
			w.WriteHeader(http.StatusUnauthorized)
			io.WriteString(w, `{"error":{"message":"unauthorized"}}`)
			return false
		}
		return true
	})
	cfgB := provider("model-b", "[1,0,0,0]", nil)

	cv := openRecoveryVectorDB(t, cfgA, openPrivacyJobsStore(t, filepath.Join(t.TempDir(), "memory.db")))
	var hookRuns atomic.Int32
	cv.OnRecovered(func() { hookRuns.Add(1) })
	waitForRecovery(t, "failed startup check", cv.IsReady)
	waitForRecovery(t, "recovery loop", func() bool { return requestsA.Load() > 2 })
	if !cv.IsDisabled() || !cv.RecoveryPending() {
		t.Fatalf("disabled=%v pending=%v", cv.IsDisabled(), cv.RecoveryPending())
	}

	if !cv.EnableEmbeddings(cfgB) {
		t.Fatal("EnableEmbeddings refused a disabled store")
	}
	waitForRecovery(t, "switch-on", func() bool { return !cv.IsDisabled() && hookRuns.Load() > 0 })
	ids, err := cv.StoreDocument("Garage", "The garage door code is kept in the vault.")
	if err != nil || len(ids) != 1 {
		t.Fatalf("store ids=%v err=%v", ids, err)
	}
	if _, found, err := cv.SearchMemoriesOnly("garage door", 5); err != nil || len(found) != 1 || found[0] != ids[0] {
		t.Fatalf("search ids=%v err=%v", found, err)
	}

	down.Store(false)
	ended := requestsA.Load()
	time.Sleep(100 * time.Millisecond)
	if got := requestsA.Load(); got != ended {
		t.Fatalf("the replaced provider is still checked: %d requests, then %d", ended, got)
	}
	if got := cv.EmbeddingFingerprint(); !strings.HasSuffix(got, "|model-b") {
		t.Fatalf("fingerprint = %q", got)
	}
	if cv.EnableEmbeddings(cfgB) {
		t.Fatal("EnableEmbeddings accepted an enabled store")
	}
	if hookRuns.Load() != 1 || cv.RecoveryPending() {
		t.Fatalf("hook runs=%d pending=%v", hookRuns.Load(), cv.RecoveryPending())
	}
}
