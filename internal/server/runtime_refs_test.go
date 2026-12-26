package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/memory"
	"aurago/internal/security"
)

// whileReading runs read again and again in the background until change returns. The race
// detector then checks that both sides use the same lock.
func whileReading(read, change func()) {
	started := make(chan struct{})
	stop := make(chan struct{})
	done := make(chan struct{})
	go func() {
		defer close(done)
		read()
		close(started)
		for {
			select {
			case <-stop:
				return
			default:
				read()
			}
		}
	}()
	defer func() {
		close(stop)
		<-done
	}()
	<-started
	change()
}

func TestLLMGuardianIsReplacedWhileItIsRead(t *testing.T) {
	s, _ := newOAuthHandlerTestServer(t, "https://accounts.example/token")
	s.Cfg.LLMGuardian.Enabled = true
	s.Cfg.LLMGuardian.Provider = "main"
	s.Cfg.ResolveProviders()
	s.LLMGuardian = security.NewLLMGuardian(s.Cfg, s.Logger)
	before := s.LLMGuardian
	handler := handleDashboardGuardian(s)

	whileReading(func() {
		handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/api/dashboard/guardian", nil))
	}, func() {
		applyOAuthTokenToRuntime(s)
	})

	if s.LLMGuardian == nil || s.LLMGuardian == before {
		t.Fatalf("LLMGuardian was not replaced: %p, before %p", s.LLMGuardian, before)
	}
}

func TestSetupReplacesTheMemoryStoreWhileItIsRead(t *testing.T) {
	embedder := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"object":"list","data":[{"object":"embedding","index":0,"embedding":[0.1,0.2,0.3]}]}`))
	}))
	t.Cleanup(embedder.Close)

	s := newBootstrapTestServer(t, "127.0.0.1", false)
	root := filepath.Dir(s.Cfg.ConfigPath)
	if !strings.HasPrefix(s.Cfg.Directories.VectorDBDir, root) {
		t.Fatalf("vector DB directory %q is outside the test directory %q", s.Cfg.Directories.VectorDBDir, root)
	}

	// Cleanups run last first: the new store, the old store, the SQLite memory, the directories.
	stm, err := memory.NewSQLiteMemory(filepath.Join(t.TempDir(), "memory.db"), s.Logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	t.Cleanup(func() { _ = stm.Close() })
	s.ShortTermMem = stm

	disabledCfg := &config.Config{}
	disabledCfg.Embeddings.Provider = "disabled"
	disabledCfg.Directories.VectorDBDir = t.TempDir()
	old, err := memory.NewChromemVectorDB(disabledCfg, s.Logger)
	if err != nil {
		t.Fatalf("NewChromemVectorDB: %v", err)
	}
	t.Cleanup(func() { _ = old.Close() })
	s.LongTermMem = old
	t.Cleanup(func() {
		if s.LongTermMem != nil {
			_ = s.LongTermMem.Close()
		}
	})

	var patch map[string]interface{}
	if err := json.Unmarshal([]byte(setupClaimPatch(t)), &patch); err != nil {
		t.Fatal(err)
	}
	patch["providers"] = append(patch["providers"].([]interface{}), map[string]interface{}{
		"id": "embed", "type": "openai", "name": "Embeddings", "base_url": embedder.URL + "/v1",
		"api_key": "sk-embed", "model": "embed-test",
	})
	patch["embeddings"] = map[string]interface{}{"provider": "embed"}
	body, err := json.Marshal(patch)
	if err != nil {
		t.Fatal(err)
	}
	addSetupCSRFTokenForTest(s, "csrf-memory")

	var rec *httptest.ResponseRecorder
	whileReading(func() {
		serverEmbeddingRuntime(s)
	}, func() {
		rec = postSetup(s, "127.0.0.1:50000", string(body), map[string]string{
			"X-CSRF-Token":   "csrf-memory",
			"Origin":         "http://example.com",
			"Sec-Fetch-Site": "same-origin",
		})
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d body=%s", rec.Code, rec.Body.String())
	}

	if s.LongTermMem == memory.VectorDB(old) {
		t.Fatal("the memory store was not replaced")
	}
	if !old.IsClosed() {
		t.Fatal("the old memory store is still open")
	}
	next, ok := s.LongTermMem.(*memory.ChromemVectorDB)
	if !ok || next.IsClosed() {
		t.Fatalf("new memory store = %T, want an open *memory.ChromemVectorDB", s.LongTermMem)
	}
}
