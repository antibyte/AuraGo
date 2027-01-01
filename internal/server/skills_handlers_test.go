package server

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/tools"

	openai "github.com/sashabaranov/go-openai"
)

func TestDecodeSkillDraftAcceptsAliasesAndStringLists(t *testing.T) {
	t.Parallel()

	raw := `Here is your draft:
{
  "skill_name": "api_summary",
  "description": "Summarizes API responses",
  "category": "automation",
  "tags": "api, summary, api",
  "dependencies": "requests\npyyaml",
  "python_code": "print('ok')"
}`

	draft, err := decodeSkillDraft(raw)
	if err != nil {
		t.Fatalf("decodeSkillDraft returned error: %v", err)
	}
	if draft.Name != "api_summary" {
		t.Fatalf("expected normalized name, got %q", draft.Name)
	}
	if draft.Code != "print('ok')" {
		t.Fatalf("expected normalized code, got %q", draft.Code)
	}
	if len(draft.Tags) != 2 || draft.Tags[0] != "api" || draft.Tags[1] != "summary" {
		t.Fatalf("unexpected tags: %#v", draft.Tags)
	}
	if len(draft.Dependencies) != 2 || draft.Dependencies[0] != "requests" || draft.Dependencies[1] != "pyyaml" {
		t.Fatalf("unexpected dependencies: %#v", draft.Dependencies)
	}
}

func TestDecodeSkillDraftSkipsEchoedSchemaObject(t *testing.T) {
	t.Parallel()

	raw := `Schema: {"name":"...","description":"...","category":"...","tags":[...],"dependencies":[...],"code":"..."}.

Actual draft:
{
  "name": "mac_lookup",
  "description": "Looks up a MAC vendor",
  "category": "network",
  "tags": ["mac", "network"],
  "dependencies": ["requests"],
  "code": "print('ok')"
}`

	draft, err := decodeSkillDraft(raw)
	if err != nil {
		t.Fatalf("decodeSkillDraft returned error: %v", err)
	}
	if draft.Name != "mac_lookup" {
		t.Fatalf("expected actual draft name, got %q", draft.Name)
	}
	if draft.Code != "print('ok')" {
		t.Fatalf("expected actual draft code, got %q", draft.Code)
	}
}

func TestGeneratedSkillNeedsRepairForSubprocessDraft(t *testing.T) {
	t.Parallel()

	draft := &generatedSkillDraft{
		Name: "dns_test",
		Code: "import sys,json,subprocess\nsubprocess.run(['ping','-c','4','8.8.8.8'])\njson.dump({}, sys.stdout)",
	}

	needsRepair, reason := generatedSkillNeedsRepair(draft)
	if !needsRepair {
		t.Fatal("expected subprocess draft to require repair")
	}
	if reason == "" {
		t.Fatal("expected non-empty repair reason")
	}
}

func TestGeneratedSkillNeedsRepairAllowsSafeDraft(t *testing.T) {
	t.Parallel()

	draft := &generatedSkillDraft{
		Name: "dns_test",
		Code: "import sys, json, socket\nargs = json.load(sys.stdin)\nhost = args.get('host', 'example.com')\njson.dump({'host': host, 'ip': socket.gethostbyname(host)}, sys.stdout)",
	}

	needsRepair, reason := generatedSkillNeedsRepair(draft)
	if needsRepair {
		t.Fatalf("expected safe draft to pass, got reason %q", reason)
	}
}

func TestGeneratedSkillLooksLikePlaceholder(t *testing.T) {
	t.Parallel()

	draft := &generatedSkillDraft{
		Name:         "...",
		Description:  "...",
		Category:     "...",
		Tags:         []string{"..."},
		Dependencies: []string{"..."},
		Code:         "...",
	}

	if !generatedSkillLooksLikePlaceholder(draft) {
		t.Fatal("expected placeholder draft to be rejected")
	}
}

func TestGeneratedSkillPlaceholderIssuesDetectsSchemaEchoCode(t *testing.T) {
	t.Parallel()

	draft := &generatedSkillDraft{
		Name:        "dns_test",
		Description: "Checks DNS resolution",
		Category:    "category",
		Code:        "python code as a single JSON string",
	}

	issues := generatedSkillPlaceholderIssues(draft)
	if len(issues) == 0 {
		t.Fatal("expected placeholder issues for schema echo draft")
	}
}

func TestDecodeSkillDraftAcceptsNestedDraftObject(t *testing.T) {
	t.Parallel()

	raw := `{"status":"ok","draft":{"name":"api_summary","description":"Summarizes APIs","category":"automation","tags":["api"],"dependencies":["requests"],"code":"print('ok')"}}`

	draft, err := decodeSkillDraft(raw)
	if err != nil {
		t.Fatalf("decodeSkillDraft returned error: %v", err)
	}
	if draft.Name != "api_summary" {
		t.Fatalf("expected nested draft name, got %q", draft.Name)
	}
}

func TestDecodeSkillDraftAcceptsSingleQuotedObject(t *testing.T) {
	t.Parallel()

	raw := `{
  'name': 'dns_test',
  'description': 'Checks DNS resolution',
  'category': 'network',
  'tags': ['dns', 'network',],
  'dependencies': ['dnspython'],
  'code': "print('ok')",
}`

	draft, err := decodeSkillDraft(raw)
	if err != nil {
		t.Fatalf("decodeSkillDraft returned error: %v", err)
	}
	if draft.Name != "dns_test" {
		t.Fatalf("expected single-quoted name, got %q", draft.Name)
	}
	if draft.Code != "print('ok')" {
		t.Fatalf("expected single-quoted draft code, got %q", draft.Code)
	}
	if len(draft.Tags) != 2 {
		t.Fatalf("expected normalized tags, got %#v", draft.Tags)
	}
}

func TestDecodeSkillDraftAcceptsPythonStyleLiterals(t *testing.T) {
	t.Parallel()

	raw := `{
  'draft': {
    'name': 'dns_test',
    'description': 'Checks DNS resolution',
    'category': 'Network',
    'tags': ['dns', 'network'],
    'dependencies': None,
    'enabled': False,
    'code': 'print("ok")'
  }
}`

	draft, err := decodeSkillDraft(raw)
	if err != nil {
		t.Fatalf("decodeSkillDraft returned error: %v", err)
	}
	if draft.Name != "dns_test" {
		t.Fatalf("expected python-style draft name, got %q", draft.Name)
	}
	if draft.Code != `print("ok")` {
		t.Fatalf("expected python-style draft code, got %q", draft.Code)
	}
}

func TestDecodeSkillDraftRequiresCode(t *testing.T) {
	t.Parallel()

	_, err := decodeSkillDraft(`{"name":"empty","description":"no code"}`)
	if err == nil {
		t.Fatal("expected error for missing code")
	}
}

func TestDecodeSkillDraftAllowsMissingNameWhenCodeExists(t *testing.T) {
	t.Parallel()

	draft, err := decodeSkillDraft(`{"description":"checks dns","code":"print('ok')"}`)
	if err != nil {
		t.Fatalf("decodeSkillDraft returned error: %v", err)
	}
	if draft.Code != "print('ok')" {
		t.Fatalf("expected code to survive, got %q", draft.Code)
	}
}

func TestIsAllowedSkillUploadFilename(t *testing.T) {
	t.Parallel()

	if !isAllowedSkillUploadFilename("dns_test.py") {
		t.Fatal("expected .py file to be allowed")
	}
	if isAllowedSkillUploadFilename("dns_test.zip") {
		t.Fatal("expected non-.py file to be rejected")
	}
}

func TestSkillCreationRejectsInvalidCodeBeforeSaving(t *testing.T) {
	s, mgr := newTestSkillDocServer(t)
	for _, tc := range []struct {
		handler http.HandlerFunc
		body    string
	}{
		{handleCreateSkill(s), `{"name":"bad_code","code":"a\u0000b"}`},
		{handleImportSkill(s), `{"manifest":{"name":"bad_code"},"code":"a\u0000b"}`},
	} {
		rec := httptest.NewRecorder()
		tc.handler(rec, httptest.NewRequest(http.MethodPost, "/", bytes.NewBufferString(tc.body)))
		if rec.Code != http.StatusBadRequest || !bytes.Contains(rec.Body.Bytes(), []byte(`"rejected"`)) {
			t.Errorf("validation: %d %s", rec.Code, rec.Body.String())
		}
		if sk, _ := mgr.GetSkillByName("bad_code"); sk != nil {
			t.Fatal("invalid code was registered")
		}
	}
}

func TestHandleImportSkillRunsRequiredScanWithoutActivation(t *testing.T) {
	s, mgr := newTestSkillDocServer(t)
	s.Cfg.Tools.SkillManager.RequireScan = true
	s.Cfg.Tools.SkillManager.AutoEnableClean = true
	rec := httptest.NewRecorder()
	body := `{"manifest":{"name":"count_values"},"code":"print(42)"}`
	handleImportSkill(s)(rec, httptest.NewRequest(http.MethodPost, "/", bytes.NewBufferString(body)))
	sk, err := mgr.GetSkillByName("count_values")
	if rec.Code != http.StatusCreated || err != nil || sk == nil || sk.Enabled || sk.SecurityStatus != tools.SecurityClean {
		t.Fatalf("import: %d %s, %+v, %v", rec.Code, rec.Body.String(), sk, err)
	}
}

func TestHandleUploadSkillRejectsNonPythonFiles(t *testing.T) {
	t.Parallel()

	cfg := &config.Config{}
	cfg.Tools.SkillManager.AllowUploads = true
	s := &Server{
		Cfg:          cfg,
		Logger:       slog.Default(),
		SkillManager: &tools.SkillManager{},
	}

	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile("file", "dns_test.zip")
	if err != nil {
		t.Fatalf("CreateFormFile: %v", err)
	}
	if _, err := io.WriteString(part, "fake"); err != nil {
		t.Fatalf("WriteString: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/skills/upload", body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	rec := httptest.NewRecorder()

	handleUploadSkill(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusBadRequest, rec.Body.String())
	}
	if !bytes.Contains(rec.Body.Bytes(), []byte(".py")) {
		t.Fatalf("expected .py hint in response, got %s", rec.Body.String())
	}
}

func TestHandleSkillSpectorStatusReportsDisabledConfig(t *testing.T) {
	t.Parallel()

	s := &Server{
		Cfg:    &config.Config{},
		Logger: slog.New(slog.NewTextHandler(io.Discard, nil)),
	}
	s.Cfg.Tools.SkillManager.SkillSpector.CommandPath = "skillspector"
	s.Cfg.Tools.SkillManager.SkillSpector.TimeoutSeconds = 60
	s.Cfg.Tools.SkillManager.SkillSpector.MaxOutputKB = 512

	req := httptest.NewRequest(http.MethodGet, "/api/skills/skillspector/status", nil)
	rec := httptest.NewRecorder()

	handleSkillSpectorStatus(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d, want %d; body=%s", rec.Code, http.StatusOK, rec.Body.String())
	}
	var payload struct {
		Status      string `json:"status"`
		Enabled     bool   `json:"enabled"`
		CommandPath string `json:"command_path"`
		Available   bool   `json:"available"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if payload.Status != "ok" || payload.Enabled || payload.CommandPath != "skillspector" || payload.Available {
		t.Fatalf("unexpected payload: %+v", payload)
	}
}

func TestFallbackGeneratedSkillName(t *testing.T) {
	t.Parallel()

	got := fallbackGeneratedSkillName("Check DNS for a host")
	if got == "" || got == "generated_skill" {
		t.Fatalf("expected derived fallback name, got %q", got)
	}
}

func TestHandleGenerateSkillDraftHonorsProviderBudget(t *testing.T) {
	s, _ := newTestSkillDocServer(t)
	s.Cfg.CircuitBreaker.LLMTimeoutSeconds = 100
	s.LLMClient = &beyondFakeLLM{attempt: func(ctx context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
		deadline, ok := ctx.Deadline()
		if remaining := time.Until(deadline); !ok || remaining < 95*time.Second || remaining > 100*time.Second {
			t.Errorf("draft budget = %v, want about 100s", remaining)
		}
		return beyondTextAnswer(`{"name":"echo_test","description":"Echo input","code":"import sys, json\nprint(json.dumps(json.load(sys.stdin)))"}`), nil
	}}
	for _, expired := range []bool{false, true} {
		req := httptest.NewRequest(http.MethodPost, "/api/skills/generate", bytes.NewBufferString(`{"prompt":"Echo input"}`))
		want := http.StatusOK
		if expired {
			ctx, cancel := context.WithDeadline(req.Context(), time.Now().Add(-time.Second))
			defer cancel()
			req = req.WithContext(ctx)
			want = http.StatusGatewayTimeout
		}
		rec := httptest.NewRecorder()
		handleGenerateSkillDraft(s)(rec, req)
		if rec.Code != want {
			t.Errorf("expired=%t: %d %s", expired, rec.Code, rec.Body.String())
		}
	}
}

func TestHandleGenerateSkillDraftRequiresSkillManager(t *testing.T) {
	t.Parallel()

	s := &Server{
		Cfg:    &config.Config{},
		Logger: slog.New(slog.NewTextHandler(io.Discard, nil)),
	}

	req := httptest.NewRequest(http.MethodPost, "/api/skills/generate", bytes.NewBufferString(`{"prompt":"make a skill"}`))
	rec := httptest.NewRecorder()

	handleGenerateSkillDraft(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503, got %d", rec.Code)
	}

	var payload map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("failed to decode error response: %v", err)
	}
	if payload["error"] == "" {
		t.Fatal("expected error message in response")
	}
}

func TestHandleGenerateSkillDraftRequiresLLMClient(t *testing.T) {
	t.Parallel()

	s := &Server{
		Cfg:          &config.Config{},
		Logger:       slog.New(slog.NewTextHandler(io.Discard, nil)),
		SkillManager: &tools.SkillManager{},
	}

	req := httptest.NewRequest(http.MethodPost, "/api/skills/generate", bytes.NewBufferString(`{"prompt":"make a skill"}`))
	rec := httptest.NewRecorder()

	handleGenerateSkillDraft(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503, got %d", rec.Code)
	}

	var payload map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("failed to decode error response: %v", err)
	}
	if payload["error"] == "" {
		t.Fatal("expected error message in response")
	}
}
