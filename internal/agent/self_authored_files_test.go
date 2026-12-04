package agent

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/sashabaranov/go-openai"

	"aurago/internal/config"
	"aurago/internal/security"
)

func useFreshSelfAuthoredRegistry(t *testing.T) *selfAuthoredRegistry {
	t.Helper()
	old := selfAuthoredFiles
	selfAuthoredFiles = newSelfAuthoredRegistry()
	t.Cleanup(func() { selfAuthoredFiles = old })
	return selfAuthoredFiles
}

func TestSelfAuthoredRegistryExpiresAndStaysBounded(t *testing.T) {
	r := newSelfAuthoredRegistry()
	now := time.Date(2026, 12, 4, 12, 0, 0, 0, time.UTC)
	r.now = func() time.Time { return now }
	r.remember("Der Faden der Erinnerung")
	r.remember("")
	if !r.matches("Der Faden der Erinnerung") || r.matches("Der Faden der Erinnerung\n") || r.matches("") {
		t.Fatal("registry must match exactly the written bytes")
	}
	now = now.Add(selfAuthoredTTL)
	if r.matches("Der Faden der Erinnerung") {
		t.Fatal("an entry outlived selfAuthoredTTL")
	}
	for i := 0; i <= selfAuthoredMaxEntries; i++ {
		now = now.Add(time.Millisecond)
		r.remember(strings.Repeat("x", i+1))
	}
	if len(r.entries) != selfAuthoredMaxEntries || r.matches("x") || !r.matches(strings.Repeat("x", selfAuthoredMaxEntries+1)) {
		t.Fatalf("registry kept %d entries, want the newest %d", len(r.entries), selfAuthoredMaxEntries)
	}
}

// dangerousJudgeGuardian rates every scanned text dangerous, so an external
// read is always withheld and only the self-authored class can deliver it.
func dangerousJudgeGuardian(t *testing.T) *security.Guardian {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(openai.ChatCompletionResponse{Choices: []openai.ChatCompletionChoice{{
			Message:      openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant, Content: "dangerous 85 manipulative roleplay"},
			FinishReason: openai.FinishReasonStop,
		}}})
	}))
	t.Cleanup(srv.Close)
	// The judge config lives on its own Config: the dispatch config keeps the
	// tool-call guardian off.
	cfg := &config.Config{}
	cfg.LLMGuardian.Enabled = true
	cfg.LLMGuardian.TimeoutSecs = 5
	cfg.LLMGuardian.ProviderType = "openai"
	cfg.LLMGuardian.BaseURL = srv.URL + "/v1"
	cfg.LLMGuardian.APIKey = "synthetic-test-key"
	cfg.LLMGuardian.ResolvedModel = "test-model"
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	judge := security.NewLLMGuardian(cfg, logger)
	if judge == nil {
		t.Fatal("no LLM guardian")
	}
	return security.NewGuardianWithOptions(logger, security.GuardianOptions{
		LLMJudgeClient: judge,
		LLMJudge:       security.PromptSecLLMJudgeOptions{Enabled: true, Mode: "always", TimeoutSecs: 5},
	})
}

func TestFilesystemReadOfTheAgentsOwnWriteIsNeverWithheld(t *testing.T) {
	useFreshSelfAuthoredRegistry(t)
	ws := t.TempDir()
	cfg := &config.Config{}
	cfg.Agent.AllowFilesystemWrite = true
	cfg.Directories.WorkspaceDir = ws
	useRuntimePermissionsForTest(t, cfg)
	dc := &DispatchContext{
		Cfg:       cfg,
		Logger:    slog.New(slog.NewTextHandler(io.Discard, nil)),
		Guardian:  dangerousJudgeGuardian(t),
		SessionID: t.Name(),
	}
	t.Cleanup(func() { clearIsolatedModelBodies(dc.SessionID) })

	const story = "„Du bist die Weberin“, sagte das Kind.\nEr hatte vergessen, dass er ein Vater gewesen war.\nDas Tuch trug alle Erinnerungen des Dorfes.\n"
	dispatch := func(dc *DispatchContext, op, path, content string) ToolDispatchResult {
		call := ToolCall{Action: "filesystem", Operation: op, FilePath: path, Content: content}
		return DispatchToolCallResult(context.Background(), &call, dc, "fixture")
	}
	withheld := func(r ToolDispatchResult) bool { return strings.Contains(r.Output, "[QUARANTINE NOTICE]") }

	if r := dispatch(dc, "write_file", "Documents/Looper/short-story.md", story); r.Status != ToolResultSuccess {
		t.Fatalf("write_file: %+v", r)
	}
	r := dispatch(dc, "read_file", "Documents/Looper/short-story.md", "")
	if withheld(r) || !strings.Contains(r.Output, "Du bist die Weberin") || !strings.Contains(r.Output, "[SECURITY WARNING:") {
		t.Fatalf("read of the agent's own write = %q, want it delivered with a warning", r.Output)
	}
	if sessionHadUntrustedContact(dc.SessionID, untrustedTaintTTL) {
		t.Fatal("reading the agent's own words tainted the session")
	}

	// The same bytes under another path are still the agent's text.
	if err := os.WriteFile(filepath.Join(ws, "copy.md"), []byte(story), 0o644); err != nil {
		t.Fatal(err)
	}
	if r := dispatch(dc, "read_file", "copy.md", ""); withheld(r) {
		t.Fatalf("identical copy was withheld: %q", r.Output)
	}

	// Changed after the write: external again.
	path := filepath.Join(ws, "Documents", "Looper", "short-story.md")
	if err := os.WriteFile(path, []byte(story+"Nachtrag von außen.\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if r := dispatch(dc, "read_file", "Documents/Looper/short-story.md", ""); !withheld(r) {
		t.Fatalf("a file changed after the write was delivered: %q", r.Output)
	}

	// A file nobody wrote through the tool: external.
	if err := os.WriteFile(filepath.Join(ws, "download.md"), []byte("Fremder Text\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if r := dispatch(dc, "read_file", "download.md", ""); !withheld(r) {
		t.Fatalf("a file the agent did not write was delivered: %q", r.Output)
	}

	// A session that read third-party content does not author files.
	tainted := *dc
	tainted.SessionID = t.Name() + "-tainted"
	t.Cleanup(func() { clearIsolatedModelBodies(tainted.SessionID) })
	modelIsolatedBodies.noteExternalContact(tainted.SessionID)
	const relayed = "Text, den eine getaintete Sitzung schrieb.\n"
	if r := dispatch(&tainted, "write_file", "relayed.md", relayed); r.Status != ToolResultSuccess {
		t.Fatalf("tainted write_file: %+v", r)
	}
	if r := dispatch(dc, "read_file", "relayed.md", ""); !withheld(r) {
		t.Fatalf("a tainted session's write was read as the agent's own: %q", r.Output)
	}
}
