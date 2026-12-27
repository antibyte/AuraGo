package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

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

// The heartbeat, the maintenance loop, the file indexer, the bots and the knowledge
// graph all get the memory store when the server starts. After the setup that very
// store has to work, because none of them asks for it again.
func TestSetupSwitchesOnTheMemoryStoreThatServicesHold(t *testing.T) {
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

	stm, err := memory.NewSQLiteMemory(filepath.Join(t.TempDir(), "memory.db"), s.Logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	t.Cleanup(func() { _ = stm.Close() })
	s.ShortTermMem = stm

	disabledCfg := &config.Config{}
	disabledCfg.Embeddings.Provider = "disabled"
	disabledCfg.Directories.VectorDBDir = t.TempDir()
	held, err := memory.NewChromemVectorDB(disabledCfg, s.Logger)
	if err != nil {
		t.Fatalf("NewChromemVectorDB: %v", err)
	}
	t.Cleanup(func() { _ = held.Close() })
	s.LongTermMem = held
	// main registers the graph's semantic search and the startup indexing like this.
	skippedWork := make(chan struct{})
	held.OnRecovered(func() { close(skippedWork) })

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

	select {
	case <-skippedWork:
	case <-time.After(15 * time.Second):
		t.Fatalf("the work skipped at startup never ran: closed=%v disabled=%v", held.IsClosed(), held.IsDisabled())
	}
	if s.currentLongTermMem() != memory.VectorDB(held) {
		t.Fatal("the server uses another memory store than its services")
	}
	ids, err := held.StoreDocument("Garage", "The garage door opens with the blue remote.")
	if err != nil || len(ids) != 1 {
		t.Fatalf("store through a service: ids=%v err=%v", ids, err)
	}
}

// runningMemoryStore is a memory store that is either on, or off and unable to
// switch on.
type runningMemoryStore struct {
	memory.VectorDB
	disabled bool
}

func (f runningMemoryStore) IsDisabled() bool                     { return f.disabled }
func (f runningMemoryStore) IsReady() bool                        { return true }
func (f runningMemoryStore) EnableEmbeddings(*config.Config) bool { return false }

func TestSetupReportsARestartWhenTheRunningMemoryStoreKeepsItsProvider(t *testing.T) {
	tests := []struct {
		name     string
		disabled bool
		change   bool
		want     bool
	}{
		{"running store, another provider", false, true, true},
		{"running store, same settings", false, false, false},
		{"store off that refuses to switch on", true, true, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := newBootstrapTestServer(t, "127.0.0.1", false)
			s.LongTermMem = runningMemoryStore{disabled: tt.disabled}

			var patch map[string]interface{}
			if err := json.Unmarshal([]byte(setupClaimPatch(t)), &patch); err != nil {
				t.Fatal(err)
			}
			if tt.change {
				patch["providers"] = append(patch["providers"].([]interface{}), map[string]interface{}{
					"id": "embed", "type": "openai", "name": "Embeddings", "base_url": "https://embed.example/v1",
					"api_key": "sk-embed", "model": "embed-test",
				})
				patch["embeddings"] = map[string]interface{}{"provider": "embed"}
			}
			body, err := json.Marshal(patch)
			if err != nil {
				t.Fatal(err)
			}
			addSetupCSRFTokenForTest(s, "csrf-memory")
			rec := postSetup(s, "127.0.0.1:50000", string(body), map[string]string{
				"X-CSRF-Token":   "csrf-memory",
				"Origin":         "http://example.com",
				"Sec-Fetch-Site": "same-origin",
			})
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d body=%s", rec.Code, rec.Body.String())
			}
			var resp struct {
				NeedsRestart  bool     `json:"needs_restart"`
				RestartReason []string `json:"restart_reason"`
			}
			if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
				t.Fatal(err)
			}
			if got := slices.Contains(resp.RestartReason, restartReasonEmbeddings.Label); got != tt.want {
				t.Fatalf("restart reasons = %v, want embeddings listed = %v", resp.RestartReason, tt.want)
			}
			if tt.want && !resp.NeedsRestart {
				t.Fatal("needs_restart = false, want true")
			}
		})
	}
}
