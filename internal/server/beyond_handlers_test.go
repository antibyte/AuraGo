package server

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"testing/synctest"
	"time"

	"github.com/sashabaranov/go-openai"

	"aurago/internal/beyond"
	"aurago/internal/beyond/robinson"
	"aurago/internal/beyond/stuhkreis"
	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/i18n"
	"aurago/internal/llm"
	"aurago/ui"
)

// beyondFakeLLM records every request and can script responses and errors, or block until wait closes or the context ends.
type beyondFakeLLM struct {
	mu       sync.Mutex
	requests []openai.ChatCompletionRequest
	respond  func(req openai.ChatCompletionRequest) openai.ChatCompletionResponse
	attempt  func(context.Context, openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error)
	wait     <-chan struct{}
	fail     error
}

func (f *beyondFakeLLM) CreateChatCompletion(ctx context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
	f.mu.Lock()
	f.requests = append(f.requests, req)
	respond, attempt, wait, fail := f.respond, f.attempt, f.wait, f.fail
	f.mu.Unlock()
	if wait != nil {
		select {
		case <-wait:
		case <-ctx.Done():
			return openai.ChatCompletionResponse{}, ctx.Err()
		}
	}
	if fail != nil {
		return openai.ChatCompletionResponse{}, fail
	}
	if attempt != nil {
		return attempt(ctx, req)
	}
	if respond != nil {
		return respond(req), nil
	}
	return beyondTextAnswer(`{}`), nil
}

func (f *beyondFakeLLM) CreateChatCompletionStream(context.Context, openai.ChatCompletionRequest) (llm.CompletionStream, error) {
	return nil, nil
}

func (f *beyondFakeLLM) seen() []openai.ChatCompletionRequest {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]openai.ChatCompletionRequest(nil), f.requests...)
}

func beyondTextAnswer(content string) openai.ChatCompletionResponse {
	return openai.ChatCompletionResponse{
		Choices: []openai.ChatCompletionChoice{{Message: openai.ChatCompletionMessage{Content: content}, FinishReason: openai.FinishReasonStop}},
		Usage:   openai.Usage{PromptTokens: 10, CompletionTokens: 10},
	}
}

func beyondToolAnswer(text, name, args string) openai.ChatCompletionResponse {
	return openai.ChatCompletionResponse{
		Choices: []openai.ChatCompletionChoice{{
			Message: openai.ChatCompletionMessage{Content: text, ToolCalls: []openai.ToolCall{{
				ID: "call-1", Type: openai.ToolTypeFunction, Function: openai.FunctionCall{Name: name, Arguments: args},
			}}},
			FinishReason: openai.FinishReasonToolCalls,
		}},
		Usage: openai.Usage{PromptTokens: 10, CompletionTokens: 10},
	}
}

const beyondReply = `{"message":"Das sehe ich anders.","mood":"skeptical","addressed":null}`

type beyondEnv struct {
	s     *Server
	read  string
	write string
	admin string
	fake  *beyondFakeLLM
}

// beyondFixture builds a server with Beyond switched on, a fake model and tokens for reading, writing and
// administration.
func beyondFixture(t *testing.T) *beyondEnv {
	t.Helper()
	s, read, _ := testDesktopPermissionServer(t)
	write, _, err := s.TokenManager.Create("beyond rw", []string{desktopScopeRead, desktopScopeWrite}, nil)
	if err != nil {
		t.Fatal(err)
	}
	admin, _, err := s.TokenManager.Create("beyond admin", []string{desktopScopeRead, desktopScopeWrite, "admin"}, nil)
	if err != nil {
		t.Fatal(err)
	}
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.New(slog.NewTextHandler(io.Discard, nil))
	s.Cfg.ConfigPath = filepath.Join(t.TempDir(), "config.yaml")
	if err := os.WriteFile(s.Cfg.ConfigPath, []byte("server:\n  ui_language: en\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	s.Cfg.Beyond = config.BeyondConfig{
		Enabled: true, MaxCallsPerDay: 400, MaxParallelRuns: 2,
		Stuhkreis: config.BeyondStuhkreisConfig{MaxTurns: 24, TurnDelayMs: 0},
		Robinson:  config.BeyondRobinsonConfig{MaxSteps: 80, MaxDays: 7},
	}
	s.Cfg.LLM.Model = "main-model"
	s.Cfg.LLM.StructuredOutputs = true
	s.Cfg.LLM.UseNativeFunctions = true
	i18n.Load(ui.Content, s.Logger)
	fake := &beyondFakeLLM{respond: func(openai.ChatCompletionRequest) openai.ChatCompletionResponse { return beyondTextAnswer(beyondReply) }}
	previous := beyondLLMOverride
	beyondLLMOverride = fake
	t.Cleanup(func() { beyondLLMOverride = previous })
	return &beyondEnv{s: s, read: read, write: write, admin: admin, fake: fake}
}

func (e *beyondEnv) do(token, method, path, body string) *httptest.ResponseRecorder {
	var rd io.Reader
	if body != "" {
		rd = strings.NewReader(body)
	}
	r := httptest.NewRequest(method, beyondAPIBase+path, rd)
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	if body != "" {
		r.Header.Set("Content-Type", "application/json")
	}
	w := httptest.NewRecorder()
	handleBeyond(e.s).ServeHTTP(w, r)
	return w
}

func (e *beyondEnv) want(t *testing.T, w *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	if w.Code != status {
		t.Fatalf("status = %d, want %d: %s", w.Code, status, w.Body.String())
	}
	if code != "" && beyondCode(t, w) != code {
		t.Fatalf("code = %q, want %q: %s", beyondCode(t, w), code, w.Body.String())
	}
}

func beyondCode(t *testing.T, w *httptest.ResponseRecorder) string {
	t.Helper()
	var body struct {
		Code string `json:"code"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("answer is not JSON: %v\n%s", err, w.Body.String())
	}
	return body.Code
}

func beyondDecodeBody[T any](t *testing.T, w *httptest.ResponseRecorder) T {
	t.Helper()
	var out T
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatalf("answer is not JSON: %v\n%s", err, w.Body.String())
	}
	return out
}

func (e *beyondEnv) poll(t *testing.T, runID string, since int64) beyondRunAnswer {
	t.Helper()
	w := e.do(e.read, http.MethodGet, "/run/"+runID+"?since="+strconv.FormatInt(since, 10), "")
	if w.Code != http.StatusOK {
		t.Fatalf("poll status = %d: %s", w.Code, w.Body.String())
	}
	return beyondDecodeBody[beyondRunAnswer](t, w)
}

// waitRun polls until the run has ended and returns the whole event list.
func (e *beyondEnv) waitRun(t *testing.T, runID string) beyondRunAnswer {
	t.Helper()
	// Use the client cursor while the run is active. Repeatedly serializing a
	// whole island and its growing event log competes with the race-instrumented
	// model loop. Fetch the complete snapshot and history at the end.
	deadline := time.Now().Add(90 * time.Second)
	var ans beyondRunAnswer
	for time.Now().Before(deadline) {
		since := ans.Seq
		ans = e.poll(t, runID, since)
		switch ans.Status {
		case beyond.StatusFinished, beyond.StatusFailed, beyond.StatusStopped:
			if since != 0 {
				return e.poll(t, runID, 0)
			}
			return ans
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("%s run did not end (status %s, sequence %d)", ans.Kind, ans.Status, ans.Seq)
	return ans
}

// waitEvent polls until an event of the given type shows up.
func (e *beyondEnv) waitEvent(t *testing.T, runID, typ string) beyondRunAnswer {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	var ans beyondRunAnswer
	for time.Now().Before(deadline) {
		ans = e.poll(t, runID, 0)
		for _, ev := range ans.Events {
			if ev.Type == typ {
				return ans
			}
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("no %s event: %+v", typ, ans.Events)
	return ans
}

func (e *beyondEnv) cast(t *testing.T) string {
	t.Helper()
	w := e.do(e.write, http.MethodPost, "/stuhkreis/cast", "")
	e.want(t, w, http.StatusOK, "")
	cast := beyondDecodeBody[struct {
		CastID string `json:"cast_id"`
		Seats  []struct {
			Seat    int    `json:"seat"`
			Persona string `json:"persona"`
			Name    string `json:"name"`
			Poster  string `json:"poster"`
		} `json:"seats"`
	}](t, w)
	if cast.CastID == "" || len(cast.Seats) != 4 {
		t.Fatalf("cast = %+v", cast)
	}
	seen := map[string]bool{}
	for i, seat := range cast.Seats {
		if seat.Seat != i || seat.Persona == "" || seat.Name == "" || !strings.HasPrefix(seat.Poster, "/img/personas/") {
			t.Fatalf("seat %d = %+v", i, seat)
		}
		if seen[seat.Persona] {
			t.Fatalf("persona %q sits twice", seat.Persona)
		}
		seen[seat.Persona] = true
	}
	return cast.CastID
}

func (e *beyondEnv) startStuhkreis(t *testing.T, body string) string {
	t.Helper()
	w := e.do(e.write, http.MethodPost, "/stuhkreis/start", body)
	e.want(t, w, http.StatusOK, "")
	return beyondDecodeBody[struct {
		RunID string `json:"run_id"`
	}](t, w).RunID
}

func (e *beyondEnv) startRobinson(t *testing.T, body string) string {
	t.Helper()
	w := e.do(e.write, http.MethodPost, "/robinson/start", body)
	e.want(t, w, http.StatusOK, "")
	return beyondDecodeBody[struct {
		RunID string `json:"run_id"`
	}](t, w).RunID
}

func TestBeyondMeta(t *testing.T) {
	e := beyondFixture(t)
	w := e.do(e.read, http.MethodGet, "/meta?locale=de", "")
	e.want(t, w, http.StatusOK, "")
	meta := beyondDecodeBody[beyondMeta](t, w)
	if !meta.Available || meta.Reason != "" || meta.Model != "main-model" || meta.CallsLeft != 400 {
		t.Fatalf("meta = %+v", meta)
	}
	if len(meta.Personas) != 12 || len(meta.Topics) != 10 || len(meta.Tools) != len(robinson.ToolNames) {
		t.Fatalf("meta = %d personas, %d topics, %d tools", len(meta.Personas), len(meta.Topics), len(meta.Tools))
	}
	for i, topic := range meta.Topics {
		if topic.Level != i+1 || topic.ID != strconv.Itoa(i+1) || topic.Category == "" {
			t.Fatalf("topic %d = %+v", i, topic)
		}
	}
	if meta.Limits.MaxTurns != 24 || meta.Limits.MaxSteps != 80 || meta.Limits.MaxDays != 7 || meta.Limits.MaxParallelRuns != 2 {
		t.Fatalf("limits = %+v", meta.Limits)
	}
	if meta.Admin || meta.Readonly {
		t.Fatalf("admin/readonly = %v/%v", meta.Admin, meta.Readonly)
	}

	// No token, a wrong method and an unknown path.
	e.want(t, e.do("", http.MethodGet, "/meta", ""), http.StatusUnauthorized, "")
	e.want(t, e.do(e.read, http.MethodPost, "/meta", ""), http.StatusMethodNotAllowed, "method_not_allowed")
	e.want(t, e.do(e.read, http.MethodGet, "/nope", ""), http.StatusNotFound, "not_found")

	// Switched off and without a model.
	e.s.Cfg.Beyond.Enabled = false
	meta = beyondDecodeBody[beyondMeta](t, e.do(e.read, http.MethodGet, "/meta", ""))
	if meta.Available || meta.Reason != "disabled" {
		t.Fatalf("meta = %+v", meta)
	}
	e.s.Cfg.Beyond.Enabled = true
	e.s.Cfg.LLM.Model = ""
	meta = beyondDecodeBody[beyondMeta](t, e.do(e.read, http.MethodGet, "/meta", ""))
	if meta.Available || meta.Reason != "no_model" {
		t.Fatalf("meta = %+v", meta)
	}
}

func TestBeyondCastGuards(t *testing.T) {
	e := beyondFixture(t)
	e.want(t, e.do(e.read, http.MethodPost, "/stuhkreis/cast", ""), http.StatusForbidden, "")
	e.want(t, e.do("", http.MethodPost, "/stuhkreis/cast", ""), http.StatusUnauthorized, "")
	e.want(t, e.do(e.write, http.MethodGet, "/stuhkreis/cast", ""), http.StatusMethodNotAllowed, "method_not_allowed")
	e.want(t, e.do(e.write, http.MethodPost, "/stuhkreis/cast", `{"unknown":1}`), http.StatusBadRequest, "invalid_request")
	e.want(t, e.do(e.write, http.MethodPost, "/stuhkreis/cast", strings.Repeat(" ", beyondCastBody+1)), http.StatusRequestEntityTooLarge, "too_large")
	e.cast(t)
}

func TestBeyondStuhkreisRun(t *testing.T) {
	e := beyondFixture(t)
	const summary = "Die Runde verbindet Ruhe, Austausch und kleine Erfolge."
	e.fake.respond = func(req openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		if strings.Contains(req.Messages[1].Content, "Write the closing summary") {
			return beyondTextAnswer(`{"message":"` + summary + `","mood":"thoughtful","addressed":null}`)
		}
		return beyondTextAnswer(beyondReply)
	}
	castID := e.cast(t)
	runID := e.startStuhkreis(t, `{"cast_id":"`+castID+`","topic_id":"1","locale":"de","max_turns":4}`)
	ans := e.waitRun(t, runID)
	if ans.Kind != beyond.KindStuhkreis || ans.Status != beyond.StatusFinished || ans.Reason != beyond.ReasonLimit {
		t.Fatalf("run = %+v", ans)
	}
	if ans.Snapshot == nil {
		t.Fatal("the first poll carries no snapshot")
	}
	turns, thinking, summaries := 0, 0, 0
	seats := map[float64]bool{}
	for _, ev := range ans.Events {
		switch ev.Type {
		case "thinking":
			thinking++
		case "turn":
			turns++
			if ev.Data["text"] != "Das sehe ich anders." || ev.Data["mood"] != "skeptical" || ev.Data["name"] == "" {
				t.Fatalf("turn = %+v", ev.Data)
			}
			seats[ev.Data["seat"].(float64)] = true
		case "summary":
			summaries++
			if ev.Data["text"] != summary || turns != 4 || !seats[ev.Data["seat"].(float64)] {
				t.Fatalf("summary = %+v after %d turns", ev.Data, turns)
			}
		}
	}
	if turns != 4 || thinking != 5 || summaries != 1 || len(seats) != 4 {
		t.Fatalf("%d turns, %d thinking events, %d summaries, %d seats", turns, thinking, summaries, len(seats))
	}
	closing, ok := ans.Snapshot["summary"].(map[string]any)
	if !ok || closing["text"] != summary {
		t.Fatal("the snapshot does not contain the closing summary")
	}
	if ans.Seq != int64(len(ans.Events)) {
		t.Fatalf("seq = %d for %d events", ans.Seq, len(ans.Events))
	}

	// The model saw the personality, the topic and the other participants.
	requests := e.fake.seen()
	if len(requests) != 5 {
		t.Fatalf("%d model calls", len(requests))
	}
	firstTurn := ans.Snapshot["turns"].([]any)[0].(map[string]any)
	personaID := firstTurn["persona"].(string)
	body := beyondPersonaBody(e.s.Cfg, personaID)
	if body == "" || !strings.Contains(requests[0].Messages[0].Content, body) {
		t.Fatal("the speaker's full personality was not sent")
	}
	system := requests[0].Messages[0].Content
	user := requests[0].Messages[1].Content
	if !strings.Contains(system, "Stuhkreis") || !strings.Contains(system, "German") || !strings.Contains(system, "Your personality:") {
		t.Fatalf("system prompt = %q", system)
	}
	if !strings.Contains(user, "<external_data>") || !strings.Contains(user, "You are next.") {
		t.Fatalf("user prompt = %q", user)
	}
	if requests[0].ResponseFormat == nil || requests[0].ResponseFormat.Type != openai.ChatCompletionResponseFormatTypeJSONSchema {
		t.Fatalf("response format = %+v", requests[0].ResponseFormat)
	}
	for i, req := range requests {
		if len(req.Messages) != 2 || len(req.Tools) != 0 || len(req.Functions) != 0 {
			t.Fatalf("turn %d sent extra messages or tools", i+1)
		}
	}
	closingPrompt := requests[4].Messages
	closingPersona := closing["persona"].(string)
	if !strings.Contains(closingPrompt[0].Content, beyondPersonaBody(e.s.Cfg, closingPersona)) ||
		strings.Count(closingPrompt[1].Content, "Das sehe ich anders.") != 4 {
		t.Fatal("the summary lacks its full persona or the complete discussion")
	}

	// Polling again from the last sequence number returns nothing new.
	again := e.poll(t, runID, ans.Seq)
	if len(again.Events) != 0 || again.Snapshot != nil {
		t.Fatalf("second poll = %+v", again)
	}
	// The cast is consumed: a second start with it fails.
	e.want(t, e.do(e.write, http.MethodPost, "/stuhkreis/start", `{"cast_id":"`+castID+`","topic_id":"1","locale":"de"}`), http.StatusNotFound, "unknown_cast")
}

func TestBeyondStuhkreisStartGuards(t *testing.T) {
	e := beyondFixture(t)
	castID := e.cast(t)
	e.want(t, e.do(e.read, http.MethodPost, "/stuhkreis/start", `{"cast_id":"`+castID+`","topic_id":"1","locale":"de"}`), http.StatusForbidden, "")
	e.want(t, e.do(e.write, http.MethodPost, "/stuhkreis/start", `{"cast_id":"`+castID+`","topic_id":"99","locale":"de"}`), http.StatusNotFound, "unknown_topic")
	e.want(t, e.do(e.write, http.MethodPost, "/stuhkreis/start", `{"cast_id":"nope","topic_id":"1","locale":"de"}`), http.StatusNotFound, "unknown_cast")
	e.want(t, e.do(e.write, http.MethodPost, "/stuhkreis/start", `{"cast_id":"`+castID+`","topic_id":"1","locale":"de","extra":true}`), http.StatusBadRequest, "invalid_request")
	e.want(t, e.do(e.write, http.MethodPost, "/stuhkreis/start", `{"cast_id":"`+castID+`","topic_id":"1","locale":"de","max_turns":99}`), http.StatusBadRequest, "invalid_request")
	e.want(t, e.do(e.write, http.MethodPut, "/stuhkreis/start", `{}`), http.StatusMethodNotAllowed, "method_not_allowed")

	// A read-only desktop refuses the start, and a busy store refuses the second run.
	e.s.Cfg.VirtualDesktop.ReadOnly = true
	e.want(t, e.do(e.write, http.MethodPost, "/stuhkreis/start", `{"cast_id":"`+castID+`","topic_id":"1","locale":"de"}`), http.StatusForbidden, "")
	e.s.Cfg.VirtualDesktop.ReadOnly = false

	block := make(chan struct{})
	e.fake.wait = block
	first := e.startStuhkreis(t, `{"cast_id":"`+castID+`","topic_id":"1","locale":"de"}`)
	e.waitEvent(t, first, "thinking")
	e.s.Cfg.Beyond.MaxParallelRuns = 1
	second := e.cast(t)
	e.want(t, e.do(e.write, http.MethodPost, "/stuhkreis/start", `{"cast_id":"`+second+`","topic_id":"1","locale":"de"}`), http.StatusTooManyRequests, "busy")

	// Stopping works, also on a read-only desktop.
	e.s.Cfg.VirtualDesktop.ReadOnly = true
	e.want(t, e.do(e.read, http.MethodPost, "/run/"+first+"/stop", ""), http.StatusOK, "")
	close(block)
	ans := e.waitRun(t, first)
	if ans.Status != beyond.StatusStopped || ans.Reason != beyond.ReasonStopped {
		t.Fatalf("stopped run = %+v", ans)
	}
}

func TestBeyondStuhkreisInvalidReply(t *testing.T) {
	e := beyondFixture(t)
	e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		return beyondTextAnswer(`{"message":"","mood":"skeptical","addressed":null}`)
	}
	castID := e.cast(t)
	runID := e.startStuhkreis(t, `{"cast_id":"`+castID+`","topic_id":"2","locale":"de"}`)
	ans := e.waitRun(t, runID)
	if ans.Status != beyond.StatusFailed || ans.Reason != beyond.ReasonInvalid {
		t.Fatalf("run = %+v", ans)
	}
	requests := e.fake.seen()
	if len(requests) != 2 {
		t.Fatalf("%d model calls, want one and one retry", len(requests))
	}
	if requests[1].ResponseFormat == nil || requests[1].ResponseFormat.Type != openai.ChatCompletionResponseFormatTypeJSONObject {
		t.Fatalf("the retry must ask for json_object: %+v", requests[1].ResponseFormat)
	}
	if !strings.HasSuffix(requests[1].Messages[1].Content, stuhkreis.RetryReminder) {
		t.Fatalf("the retry must carry the reminder: %q", requests[1].Messages[1].Content)
	}
	if requests[1].MaxTokens != beyondStuhkreisTokens {
		t.Fatalf("an answer that does not fit the schema keeps the budget: %d", requests[1].MaxTokens)
	}
}

// A cut answer is the failure of a model that pays its reasoning from the answer budget: one retry with the
// larger budget, and the precise reason when that one is cut off as well.
func TestBeyondStuhkreisCutAnswer(t *testing.T) {
	e := beyondFixture(t)
	var log bytes.Buffer
	e.s.Logger = slog.New(slog.NewTextHandler(&log, nil))
	e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		resp := beyondTextAnswer(`{"message":"Das sehe ich`)
		resp.Choices[0].FinishReason = openai.FinishReasonLength
		resp.Usage.CompletionTokensDetails = &openai.CompletionTokensDetails{ReasoningTokens: 7}
		return resp
	}
	castID := e.cast(t)
	runID := e.startStuhkreis(t, `{"cast_id":"`+castID+`","topic_id":"2","locale":"de"}`)
	ans := e.waitRun(t, runID)
	if ans.Status != beyond.StatusFailed || ans.Reason != beyond.ReasonCut {
		t.Fatalf("run = %+v", ans)
	}
	requests := e.fake.seen()
	if len(requests) != 2 {
		t.Fatalf("%d model calls, want one and one retry", len(requests))
	}
	if requests[0].MaxTokens != beyondStuhkreisTokens || requests[1].MaxTokens != llm.ConservativeOutputTokens {
		t.Fatalf("token budgets = %d and %d, want %d and %d", requests[0].MaxTokens, requests[1].MaxTokens, beyondStuhkreisTokens, llm.ConservativeOutputTokens)
	}
	if requests[1].ResponseFormat == nil || requests[1].ResponseFormat.Type != openai.ChatCompletionResponseFormatTypeJSONSchema {
		t.Fatalf("the retry after a cut answer must keep the strict schema: %+v", requests[1].ResponseFormat)
	}
	if !strings.HasSuffix(requests[1].Messages[1].Content, stuhkreis.RetryReminder) {
		t.Fatalf("the retry must carry the reminder: %q", requests[1].Messages[1].Content)
	}
	if strings.Contains(requests[0].Messages[1].Content, stuhkreis.RetryReminder) {
		t.Fatal("the first call must not carry the reminder")
	}
	for _, want := range []string{"code=cut", "attempt=1", "attempt=2", "tokens=" + strconv.Itoa(llm.ConservativeOutputTokens), "reasoning_tokens=7"} {
		if !strings.Contains(log.String(), want) {
			t.Errorf("the log lacks %q:\n%s", want, log.String())
		}
	}
}

// The retry after a cut answer saves the discussion: the run goes on with the next contribution.
func TestBeyondStuhkreisRetriesACutAnswer(t *testing.T) {
	e := beyondFixture(t)
	e.s.Cfg.LLM.StructuredOutputs = false
	e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		if len(e.fake.seen()) == 1 { // only the first call of the run is cut off
			resp := beyondTextAnswer(`{"message":"Das sehe ich`)
			resp.Choices[0].FinishReason = openai.FinishReasonLength
			return resp
		}
		return beyondTextAnswer(beyondReply)
	}
	castID := e.cast(t)
	runID := e.startStuhkreis(t, `{"cast_id":"`+castID+`","topic_id":"2","locale":"de","max_turns":4}`)
	ans := e.waitRun(t, runID)
	if ans.Status != beyond.StatusFinished || ans.Reason != beyond.ReasonLimit {
		t.Fatalf("run = %+v", ans)
	}
	requests := e.fake.seen()
	if len(requests) != 6 { // four contributions, one retry, and the closing summary
		t.Fatalf("%d model calls, want 6", len(requests))
	}
	for _, req := range requests {
		if req.ResponseFormat != nil {
			t.Fatal("an app prompt and parse fallback should work without provider JSON mode")
		}
	}
	turns := 0
	for _, ev := range ans.Events {
		if ev.Type == "turn" {
			turns++
		}
	}
	if turns != 4 {
		t.Fatalf("%d contributions, want 4", turns)
	}
}

func TestBeyondStuhkreisReasoningBudgetOnWire(t *testing.T) {
	e := beyondFixture(t)
	beyondLLMOverride = nil
	var mu sync.Mutex
	var requests []openai.ChatCompletionRequest
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req openai.ChatCompletionRequest
		if r.URL.Path != "/v1/chat/completions" || json.NewDecoder(r.Body).Decode(&req) != nil {
			http.Error(w, "unexpected request", http.StatusBadRequest)
			return
		}
		mu.Lock()
		requests = append(requests, req)
		call := len(requests)
		mu.Unlock()
		resp := beyondTextAnswer(beyondReply)
		if call == 6 {
			resp = beyondTextAnswer("")
			resp.Choices[0].FinishReason = openai.FinishReasonLength
		}
		w.Header().Set("Content-Type", "application/json")
		if err := json.NewEncoder(w).Encode(resp); err != nil {
			t.Errorf("write response: %v", err)
		}
	}))
	t.Cleanup(provider.Close)
	const cap = 12288
	auto := false
	e.s.Cfg.Beyond.Provider = "beyond-test"
	e.s.Cfg.Providers = []config.ProviderEntry{{
		ID: "beyond-test", Type: "openai", Model: openai.GPT5Mini, BaseURL: provider.URL + "/v1",
		APIKey: "fixture", ContextWindow: 32768, MaxOutputTokens: cap,
		Capabilities: config.ProviderCapabilities{Auto: &auto, StructuredOutputs: true},
	}}
	castID := e.cast(t)
	runID := e.startStuhkreis(t, `{"cast_id":"`+castID+`","topic_id":"1","locale":"de","max_turns":7}`)
	ans := e.waitRun(t, runID)
	turns, _ := ans.Snapshot["turns"].([]any)
	if ans.Status != beyond.StatusFinished || ans.Reason != beyond.ReasonLimit || len(turns) != 7 {
		t.Fatalf("run ended with %s/%s and %d contributions", ans.Status, ans.Reason, len(turns))
	}
	mu.Lock()
	defer mu.Unlock()
	if len(requests) != 9 {
		t.Fatalf("%d provider calls, want 7 turns, 1 retry and the summary", len(requests))
	}
	for i, req := range requests {
		want := llm.ReasoningOutputTokens
		if i == 6 {
			want = cap
		}
		if req.MaxCompletionTokens != want || req.MaxTokens != 0 || req.ReasoningEffort != openai.ReasoningEffortLow {
			t.Fatalf("provider call %d: cap %d/%d and effort %q, want %d/%q", i+1, req.MaxTokens, req.MaxCompletionTokens, req.ReasoningEffort, want, openai.ReasoningEffortLow)
		}
		if len(req.Messages) != 2 || len(req.Tools) != 0 || len(req.Functions) != 0 {
			t.Fatalf("provider call %d received extra messages or tools", i+1)
		}
	}
	if requests[5].Messages[0].Content != requests[6].Messages[0].Content {
		t.Fatal("the speaker's role changed on retry")
	}
}

func TestBeyondStuhkreisSkipsRetryAtOutputCap(t *testing.T) {
	e := beyondFixture(t)
	var log bytes.Buffer
	e.s.Logger = slog.New(slog.NewTextHandler(&log, nil))
	e.s.Cfg.Beyond.MaxCallsPerDay = 1
	e.s.Cfg.LLM.Provider = "test"
	e.s.Cfg.LLM.ProviderType = "openai"
	e.s.Cfg.Providers = []config.ProviderEntry{{ID: "test", Type: "openai", Model: e.s.Cfg.LLM.Model, MaxOutputTokens: 1024}}
	e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		resp := beyondTextAnswer("")
		resp.Choices[0].FinishReason = openai.FinishReasonLength
		return resp
	}
	castID := e.cast(t)
	runID := e.startStuhkreis(t, `{"cast_id":"`+castID+`","topic_id":"2","locale":"de"}`)
	ans := e.waitRun(t, runID)
	requests := e.fake.seen()
	if ans.Status != beyond.StatusFailed || ans.Reason != beyond.ReasonCut || len(requests) != 1 || requests[0].MaxTokens != 1024 {
		t.Fatalf("run ended with %s/%s after %d calls", ans.Status, ans.Reason, len(requests))
	}
	if !strings.Contains(log.String(), "tokens=1024") || strings.Contains(log.String(), "attempt=2") {
		t.Fatalf("unexpected call log: %s", log.String())
	}
}

func TestBeyondCutRetryChecksFinalProviderLimit(t *testing.T) {
	client := &beyondFakeLLM{}
	route := llm.ModelRoute{Model: "main-model", ContextWindowOverride: 32768, MaxOutputTokensOverride: 1024}
	// Simulate older limits at planning time and a smaller cap when CompleteChat admits the call.
	rt := &beyondRoute{ChatClient: client, limits: llm.ModelLimits{Route: route, ContextWindow: 32768, MaxOutputTokens: 4096}}
	request := openai.ChatCompletionRequest{Model: route.Model}
	s := &Server{}
	_, err := s.beyondSend(context.Background(), rt, request, beyondStuhkreisTokens, beyondRetry{expand: true, afterCut: 1024})
	if !errors.Is(err, errBeyondSameCap) || len(client.seen()) != 0 {
		t.Fatalf("expected the final cap to prevent a duplicate attempt, got %v", err)
	}
	_, err = s.beyondSend(context.Background(), rt, request, beyondStuhkreisTokens, beyondRetry{expand: true, afterCut: 600})
	if err != nil || rt.output.limit != 1024 || len(client.seen()) != 1 {
		t.Fatalf("expected one send at the final cap, got %d calls with cap %d and error %v", len(client.seen()), rt.output.limit, err)
	}
}

func TestBeyondStuhkreisUnusableAnswer(t *testing.T) {
	e := beyondFixture(t)
	e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		return beyondTextAnswer("")
	}
	castID := e.cast(t)
	runID := e.startStuhkreis(t, `{"cast_id":"`+castID+`","topic_id":"2","locale":"de"}`)
	ans := e.waitRun(t, runID)
	if ans.Status != beyond.StatusFailed || ans.Reason != beyond.ReasonUnusable {
		t.Fatalf("run = %+v", ans)
	}
	if calls := len(e.fake.seen()); calls != 2 {
		t.Fatalf("%d model calls, want one and one retry", calls)
	}
}

// A provider that fails is not retried: a second call would spend a counter unit on the same failure.
func TestBeyondStuhkreisKeepsAProviderError(t *testing.T) {
	e := beyondFixture(t)
	var log bytes.Buffer
	e.s.Logger = slog.New(slog.NewTextHandler(&log, nil))
	e.fake.fail = errors.New("the provider is down")
	castID := e.cast(t)
	runID := e.startStuhkreis(t, `{"cast_id":"`+castID+`","topic_id":"2","locale":"de"}`)
	ans := e.waitRun(t, runID)
	if ans.Status != beyond.StatusFailed || ans.Reason != beyond.ReasonProvider {
		t.Fatalf("run = %+v", ans)
	}
	if calls := len(e.fake.seen()); calls != 1 {
		t.Fatalf("%d model calls, a provider error must not be retried", calls)
	}
	if !strings.Contains(log.String(), "code=provider") {
		t.Errorf("the log lacks code=provider:\n%s", log.String())
	}
}

// Every failure of a call ends in its own reason and its own log code, and only a call that reached the
// provider uses up a unit of the daily counter.
func TestBeyondCallReasons(t *testing.T) {
	e := beyondFixture(t)
	var log bytes.Buffer
	e.s.Logger = slog.New(slog.NewTextHandler(&log, nil))
	rt, err := e.s.acquireBeyond()
	if err != nil {
		t.Fatal(err)
	}
	cfg := e.s.ConfigSnapshot()
	meta := beyondCallMeta{run: "run", kind: beyond.KindStuhkreis, step: 1, attempt: 1}
	providerErr := errors.New("the provider is down")
	for _, tc := range []struct {
		err      error
		reason   string
		consumed bool
	}{
		{errBeyondWithheld, beyond.ReasonWithheld, false},
		{errBeyondContext, beyond.ReasonContext, false},
		{errBeyondCut, beyond.ReasonCut, true},
		{errBeyondSameCap, beyond.ReasonCut, false},
		{errBeyondBad, beyond.ReasonUnusable, true},
		{errBeyondBudget, beyond.ReasonBudget, false},
		{providerErr, beyond.ReasonProvider, true},
	} {
		before := rt.counter().Left(cfg.Beyond.MaxCallsPerDay)
		reason, callErr := e.s.beyondCall(context.Background(), rt, cfg, &meta, func(context.Context, *beyondRoute) error { return tc.err })
		if reason != tc.reason || !errors.Is(callErr, tc.err) {
			t.Fatalf("%v: reason = %q, error = %v, want %q", tc.err, reason, callErr, tc.reason)
		}
		if used := before - rt.counter().Left(cfg.Beyond.MaxCallsPerDay); (used == 1) != tc.consumed {
			t.Fatalf("%v: the counter moved by %d, consumed = %v", tc.err, used, tc.consumed)
		}
	}
	for _, want := range []string{
		"code=withheld", "code=context", "code=cut", "code=unusable", "code=budget", "code=provider",
		"attempt=1",
	} {
		if !strings.Contains(log.String(), want) {
			t.Errorf("the log lacks %q:\n%s", want, log.String())
		}
	}
}

func TestBeyondRobinsonRun(t *testing.T) {
	e := beyondFixture(t)
	// max_steps is limited to 10..10000 by the configuration, so the shortest run the configuration allows is ten.
	e.s.Cfg.Beyond.Robinson.MaxSteps = 10
	e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		return beyondToolAnswer("Ich schaue mich um.", "look", `{"radius":4}`)
	}
	runID := e.startRobinson(t, `{"locale":"de","persona":"servant","seed":7}`)
	ans := e.waitRun(t, runID)
	if ans.Kind != beyond.KindRobinson || ans.Status != beyond.StatusFinished || ans.Reason != beyond.ReasonLimit {
		t.Fatalf("run = %+v", ans)
	}
	if ans.Snapshot == nil || ans.Snapshot["seed"] != float64(7) {
		t.Fatalf("snapshot = %+v", ans.Snapshot)
	}
	world, ok := ans.Snapshot["world"].(map[string]any)
	// The tiles travel as base64: a byte slice becomes a string in JSON.
	encoded, isString := world["tiles"].(string)
	raw, err := base64.StdEncoding.DecodeString(encoded)
	if !ok || !isString || err != nil || len(raw) != 40*28 {
		t.Fatalf("snapshot world = %+v", ans.Snapshot["world"])
	}
	actions, thoughts := 0, 0
	for _, ev := range ans.Events {
		switch ev.Type {
		case "thought":
			thoughts++
			if ev.Data["text"] != "Ich schaue mich um." {
				t.Fatalf("thought = %+v", ev.Data)
			}
		case "action":
			actions++
			if ev.Data["tool"] != "look" || ev.Data["ok"] != true || ev.Data["minutes"] != float64(2) {
				t.Fatalf("action = %+v", ev.Data)
			}
			if _, ok := ev.Data["world"].(map[string]any); !ok {
				t.Fatalf("action without world delta = %+v", ev.Data)
			}
			if _, ok := ev.Data["fx"].([]any); !ok {
				t.Fatalf("action without fx = %+v", ev.Data)
			}
		}
	}
	if actions != 10 || thoughts != 10 {
		t.Fatalf("%d actions, %d thoughts", actions, thoughts)
	}
	requests := e.fake.seen()
	if len(requests) != 10 || len(requests[0].Tools) != len(robinson.ToolNames) || requests[0].ToolChoice != "auto" {
		t.Fatalf("request = %d calls, %d tools, choice %v", len(requests), len(requests[0].Tools), requests[0].ToolChoice)
	}
	user := requests[0].Messages[1].Content
	if !strings.Contains(user, "Map of the island") || !strings.Contains(user, "<external_data>") || !strings.Contains(user, "Choose the next tool.") {
		t.Fatalf("user prompt = %q", user)
	}
	if !strings.Contains(requests[0].Messages[0].Content, "Du bist alleine auf einer einsamen Insel und musst überleben.") {
		t.Fatalf("system prompt = %q", requests[0].Messages[0].Content)
	}
	if system := requests[0].Messages[0].Content; !strings.Contains(system, beyondPersonaBody(e.s.Cfg, "servant")) ||
		!strings.Contains(system, beyondPersonaTraits(e.s.Cfg, "servant")) {
		t.Fatal("Robinson did not send the castaway's full profile and tendencies")
	}
}

// TestBeyondRobinsonStepsCanBeFilledUp pins that the steps of a Robinson run can be filled up: a
// run that ran out of steps keeps its island and goes on where it stopped.
func TestBeyondRobinsonStepsCanBeFilledUp(t *testing.T) {
	e := beyondFixture(t)
	e.s.Cfg.Beyond.Robinson.MaxSteps = 10
	e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		return beyondToolAnswer("Ich schaue mich um.", "look", `{"radius":4}`)
	}
	runID := e.startRobinson(t, `{"locale":"de","persona":"servant","seed":7}`)
	ans := e.waitRun(t, runID)
	if ans.Status != beyond.StatusFinished || ans.Reason != beyond.ReasonLimit {
		t.Fatalf("run = %+v", ans)
	}
	// The run knows how many steps it has and how many it may take.
	if ans.Snapshot["steps"] != float64(10) || ans.Snapshot["budget"] != float64(10) {
		t.Fatalf("snapshot = %+v", ans.Snapshot)
	}
	// A run without a name is not known.
	w := e.do(e.write, http.MethodPost, "/run/nosuchrun/steps", `{"steps":5}`)
	e.want(t, w, http.StatusNotFound, "unknown_run")
	// A number of steps that makes no sense is refused.
	w = e.do(e.write, http.MethodPost, "/run/"+runID+"/steps", `{"steps":0}`)
	e.want(t, w, http.StatusBadRequest, "invalid_request")
	w = e.do(e.write, http.MethodPost, "/run/"+runID+"/steps", `{"steps":999999}`)
	e.want(t, w, http.StatusBadRequest, "invalid_request")
	// The steps are filled up and the run goes on.
	w = e.do(e.write, http.MethodPost, "/run/"+runID+"/steps", `{"steps":5}`)
	e.want(t, w, http.StatusOK, "")
	got := beyondDecodeBody[struct {
		OK      bool `json:"ok"`
		Steps   int  `json:"steps"`
		Resumed bool `json:"resumed"`
	}](t, w)
	if !got.OK || got.Steps != 15 || !got.Resumed {
		t.Fatalf("the answer = %+v", got)
	}
	ans = e.waitRun(t, runID)
	if ans.Status != beyond.StatusFinished || ans.Reason != beyond.ReasonLimit {
		t.Fatalf("the second run = %+v", ans)
	}
	if ans.Snapshot["steps"] != float64(15) {
		t.Fatalf("the second run took %v steps", ans.Snapshot["steps"])
	}
	if calls := len(e.fake.seen()); calls != 15 {
		t.Fatalf("the model was called %d times, want 15", calls)
	}
}

// TestBeyondRobinsonStepsNeedTheRunAndTheRightScope pins that only a Robinson run can be filled up
// and that a reader alone may not.
func TestBeyondRobinsonStepsNeedTheRunAndTheRightScope(t *testing.T) {
	e := beyondFixture(t)
	e.s.Cfg.Beyond.Robinson.MaxSteps = 10
	e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		return beyondToolAnswer("Ich schaue mich um.", "look", `{"radius":4}`)
	}
	// A reader alone may not fill up the steps.
	runID := e.startRobinson(t, `{"locale":"en","seed":11}`)
	w := e.do(e.read, http.MethodPost, "/run/"+runID+"/steps", `{"steps":5}`)
	e.want(t, w, http.StatusForbidden, "")
	e.waitRun(t, runID)
	// A discussion has no steps to fill up.
	castID := e.cast(t)
	stuh := e.startStuhkreis(t, `{"cast_id":"`+castID+`","topic_id":"1","locale":"en"}`)
	w = e.do(e.write, http.MethodPost, "/run/"+stuh+"/steps", `{"steps":5}`)
	e.want(t, w, http.StatusBadRequest, "wrong_run")
	e.waitRun(t, stuh)
}

func TestBeyondRobinsonCutAnswer(t *testing.T) {
	for _, tc := range []struct {
		name     string
		recovery bool
	}{{"retry_also_cut", false}, {"retry_succeeds", true}} {
		t.Run(tc.name, func(t *testing.T) {
			e := beyondFixture(t)
			e.s.Cfg.Beyond.Robinson.MaxSteps = 10
			e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
				resp := beyondToolAnswer("Ich schaue mich um.", "look", `{"radius":4}`)
				if !tc.recovery || len(e.fake.seen()) == 1 {
					resp.Choices[0].FinishReason = openai.FinishReasonLength
				}
				return resp
			}
			runID := e.startRobinson(t, `{"locale":"de","persona":"servant","seed":7}`)
			ans := e.waitRun(t, runID)
			wantStatus, wantReason, wantActions, wantCalls := beyond.StatusFailed, beyond.ReasonCut, 0, 2
			if tc.recovery {
				wantStatus, wantReason, wantActions, wantCalls = beyond.StatusFinished, beyond.ReasonLimit, 10, 11
			}
			actions := 0
			for _, ev := range ans.Events {
				if ev.Type == "action" {
					actions++
				}
			}
			requests := e.fake.seen()
			if ans.Status != wantStatus || ans.Reason != wantReason || actions != wantActions || len(requests) != wantCalls {
				t.Fatalf("run ended with %s/%s, %d actions and %d calls", ans.Status, ans.Reason, actions, len(requests))
			}
			if requests[0].MaxTokens != beyondRobinsonTokens || requests[1].MaxTokens <= requests[0].MaxTokens {
				t.Fatalf("token budgets = %d and %d", requests[0].MaxTokens, requests[1].MaxTokens)
			}
		})
	}
}

func TestBeyondRobinsonProviderRecovery(t *testing.T) {
	const privateMessage = "fixture provider response body"
	rateLimit := &openai.APIError{HTTPStatusCode: http.StatusTooManyRequests, Message: privateMessage}
	for _, tc := range []struct {
		name        string
		err         error
		persistent  bool
		wantCalls   int
		wantActions int
		logField    string
	}{
		{"timeout_recovers", context.DeadlineExceeded, false, 11, 10, "provider_category=context_deadline"},
		{"overload_retries_once", &openai.APIError{HTTPStatusCode: http.StatusServiceUnavailable, Message: privateMessage}, true, 3, 1, "provider_http_status=503"},
		{"bad_request_fails_immediately", &openai.RequestError{HTTPStatusCode: http.StatusBadRequest, Body: []byte(privateMessage)}, false, 2, 1, "provider_http_status=400"},
		{"long_retry_after_is_respected", &llm.RateLimitError{LLMError: llm.WrapError(llm.ErrCategoryRateLimit, rateLimit, "rate limited"), RetryAfterSeconds: 300}, false, 2, 1, "provider_http_status=429"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := beyondFixture(t)
			e.s.Cfg.Beyond.Robinson.MaxSteps = 10
			var log bytes.Buffer
			e.s.Logger = slog.New(slog.NewTextHandler(&log, nil))
			var firstCallTimeLeft time.Duration
			e.fake.attempt = func(ctx context.Context, _ openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
				call := len(e.fake.seen())
				if call == 1 {
					deadline, _ := ctx.Deadline()
					firstCallTimeLeft = time.Until(deadline)
				}
				if call == 2 || (call == 3 && tc.persistent) {
					return beyondToolAnswer(privateMessage, "wait", `{"minutes":120}`), tc.err
				}
				return beyondToolAnswer("", "look", `{}`), nil
			}
			runID := e.startRobinson(t, `{"locale":"de","persona":"servant","seed":7}`)
			ans := e.waitRun(t, runID)
			wantStatus, wantReason := beyond.StatusFailed, beyond.ReasonProvider
			if tc.wantActions == 10 {
				wantStatus, wantReason = beyond.StatusFinished, beyond.ReasonLimit
			}
			actions := 0
			for _, ev := range ans.Events {
				if ev.Type == "action" {
					actions++
					if ev.Data["tool"] != "look" {
						t.Fatalf("executed a tool from a failed response: %+v", ev)
					}
				}
			}
			requests := e.fake.seen()
			if ans.Status != wantStatus || ans.Reason != wantReason || actions != tc.wantActions || len(requests) != tc.wantCalls {
				t.Fatalf("run ended with %s/%s, %d actions and %d calls", ans.Status, ans.Reason, actions, len(requests))
			}
			if len(requests) > 2 && (requests[1].Messages[1].Content != requests[2].Messages[1].Content || requests[1].MaxTokens != requests[2].MaxTokens) {
				t.Fatal("the provider retry must send the same step at the same token limit")
			}
			if firstCallTimeLeft <= beyondCallDeadline || firstCallTimeLeft > 2*time.Minute {
				t.Fatalf("Robinson call deadline = %s, want more than one minute and at most two", firstCallTimeLeft)
			}
			if !strings.Contains(log.String(), tc.logField) || strings.Contains(log.String(), privateMessage) {
				t.Fatalf("expected %s and no provider body in the model-call log", tc.logField)
			}
			rt, err := e.s.acquireBeyond()
			if err != nil {
				t.Fatal(err)
			}
			if used := e.s.Cfg.Beyond.MaxCallsPerDay - rt.counter().Left(e.s.Cfg.Beyond.MaxCallsPerDay); used != tc.wantCalls {
				t.Fatalf("daily usage = %d, want %d", used, tc.wantCalls)
			}
		})
	}
}

func TestBeyondRobinsonRetryWait(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		responseErr := &openai.APIError{HTTPStatusCode: http.StatusTooManyRequests}
		err := &llm.RateLimitError{LLMError: llm.WrapError(llm.ErrCategoryRateLimit, responseErr, "rate limited"), RetryAfterSeconds: 3}
		start := time.Now()
		if !waitBeyondRobinsonRetry(t.Context(), err) || time.Since(start) != 3*time.Second {
			t.Fatal("the retry must wait for the provider's Retry-After")
		}
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		retry := make(chan bool, 1)
		go func() { retry <- waitBeyondRobinsonRetry(ctx, err) }()
		synctest.Wait()
		cancel()
		if <-retry {
			t.Fatal("a cancelled run must not retry")
		}
	})
}

func TestBeyondRobinsonErrorsAndGiveUp(t *testing.T) {
	e := beyondFixture(t)
	e.s.Cfg.Beyond.Robinson.MaxSteps = 10
	e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		return beyondToolAnswer("", "fly", `{}`)
	}
	runID := e.startRobinson(t, `{"locale":"en","seed":11}`)
	ans := e.waitRun(t, runID)
	if ans.Status != beyond.StatusFailed || ans.Reason != beyond.ReasonInvalid {
		t.Fatalf("three unknown tools must end the run: %+v", ans)
	}

	e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		return beyondTextAnswer("Ich denke nach.")
	}
	runID = e.startRobinson(t, `{"locale":"en","seed":11}`)
	ans = e.waitRun(t, runID)
	if ans.Status != beyond.StatusFinished || ans.Reason != beyond.ReasonGaveUp {
		t.Fatalf("three steps without a tool must give up: %+v", ans)
	}

	// Two tool calls: the first one runs, the second is reported as ignored.
	e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		resp := beyondToolAnswer("", "look", `{}`)
		resp.Choices[0].Message.ToolCalls = append(resp.Choices[0].Message.ToolCalls, openai.ToolCall{
			ID: "call-2", Type: openai.ToolTypeFunction, Function: openai.FunctionCall{Name: "wait", Arguments: `{"minutes":10}`},
		})
		return resp
	}
	runID = e.startRobinson(t, `{"locale":"en","seed":11}`)
	ans = e.waitRun(t, runID)
	found := false
	for _, ev := range ans.Events {
		if ev.Type == "action" {
			found = true
			if ev.Data["tool"] != "look" || ev.Data["ignored"] != float64(1) {
				t.Fatalf("action = %+v", ev.Data)
			}
		}
	}
	if !found {
		t.Fatal("no action event")
	}

	// Arguments that are not a JSON object are rejected as a step.
	e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		return beyondToolAnswer("", "walk_to", `not json`)
	}
	runID = e.startRobinson(t, `{"locale":"en","seed":11}`)
	ans = e.waitRun(t, runID)
	if ans.Status != beyond.StatusFailed || ans.Reason != beyond.ReasonInvalid {
		t.Fatalf("broken arguments must end the run: %+v", ans)
	}
	for _, ev := range ans.Events {
		if ev.Type == "action" && ev.Data["error"] != "bad_args" {
			t.Fatalf("action = %+v", ev.Data)
		}
	}
}

func TestBeyondRobinsonGuards(t *testing.T) {
	e := beyondFixture(t)
	e.want(t, e.do(e.read, http.MethodPost, "/robinson/start", `{"locale":"de"}`), http.StatusForbidden, "")
	e.want(t, e.do(e.write, http.MethodPost, "/robinson/start", `{"locale":"de","persona":"nobody"}`), http.StatusBadRequest, "invalid_request")
	e.want(t, e.do(e.write, http.MethodPost, "/robinson/start", `{"locale":"de","seed":1,"extra":1}`), http.StatusBadRequest, "invalid_request")
	e.want(t, e.do(e.write, http.MethodPost, "/robinson/start", strings.Repeat(" ", beyondStartBody+1)), http.StatusRequestEntityTooLarge, "too_large")
	e.want(t, e.do(e.write, http.MethodGet, "/robinson/start", ""), http.StatusMethodNotAllowed, "method_not_allowed")
}

func TestBeyondRobinsonNeedsToolCalling(t *testing.T) {
	e := beyondFixture(t)
	fake := e.fake
	beyondLLMOverride = nil
	e.s.LLMClient = fake
	e.s.Cfg.LLM.UseNativeFunctions = false
	runID := e.startRobinson(t, `{"locale":"en","seed":3}`)
	ans := e.waitRun(t, runID)
	if ans.Status != beyond.StatusFailed || ans.Reason != beyond.ReasonNoTools {
		t.Fatalf("run = %+v", ans)
	}
	if len(fake.seen()) != 0 {
		t.Fatal("a model without tool calling must not be called")
	}
}

func TestBeyondRunWithoutModel(t *testing.T) {
	e := beyondFixture(t)
	e.s.Cfg.LLM.Model = ""
	castID := e.cast(t)
	runID := e.startStuhkreis(t, `{"cast_id":"`+castID+`","topic_id":"1","locale":"de"}`)
	ans := e.waitRun(t, runID)
	if ans.Status != beyond.StatusFailed || ans.Reason != beyond.ReasonNoModel {
		t.Fatalf("run = %+v", ans)
	}
	if len(e.fake.seen()) != 0 {
		t.Fatal("no model call may leave without a model")
	}
}

func TestBeyondDailyLimit(t *testing.T) {
	e := beyondFixture(t)
	e.s.Cfg.Beyond.MaxCallsPerDay = 1
	castID := e.cast(t)
	runID := e.startStuhkreis(t, `{"cast_id":"`+castID+`","topic_id":"1","locale":"de","max_turns":4}`)
	ans := e.waitRun(t, runID)
	if ans.Status != beyond.StatusFailed || ans.Reason != beyond.ReasonDailyLimit {
		t.Fatalf("run = %+v", ans)
	}
	if len(e.fake.seen()) != 1 {
		t.Fatalf("%d model calls, want 1", len(e.fake.seen()))
	}
	meta := beyondDecodeBody[beyondMeta](t, e.do(e.read, http.MethodGet, "/meta", ""))
	if meta.Available || meta.Reason != "daily_limit" || meta.CallsLeft != 0 {
		t.Fatalf("meta = %+v", meta)
	}
}

func TestBeyondBudget(t *testing.T) {
	e := beyondFixture(t)
	e.s.Cfg.Budget.Enabled = true
	e.s.Cfg.Budget.DailyLimitUSD = 0.0001
	e.s.Cfg.Budget.Enforcement = "full"
	e.s.Cfg.Budget.DefaultCost.InputPerMillion = 1
	e.s.BudgetTracker = budget.NewTracker(e.s.Cfg, e.s.Logger, t.TempDir())
	t.Cleanup(e.s.BudgetTracker.Flush)
	e.s.BudgetTracker.RecordForCategory("chat", "budget-model", 1000, 0)
	if !e.s.BudgetTracker.IsBlocked(beyondBudgetCategory) {
		t.Fatal("the test budget is not blocked")
	}
	castID := e.cast(t)
	runID := e.startStuhkreis(t, `{"cast_id":"`+castID+`","topic_id":"1","locale":"de"}`)
	ans := e.waitRun(t, runID)
	if ans.Status != beyond.StatusFailed || ans.Reason != beyond.ReasonBudget {
		t.Fatalf("run = %+v", ans)
	}
	meta := beyondDecodeBody[beyondMeta](t, e.do(e.read, http.MethodGet, "/meta", ""))
	if meta.Available || meta.Reason != "budget" {
		t.Fatalf("meta = %+v", meta)
	}
}

func TestBeyondRunGuards(t *testing.T) {
	e := beyondFixture(t)
	e.want(t, e.do(e.read, http.MethodGet, "/run/nope", ""), http.StatusNotFound, "unknown_run")
	e.want(t, e.do(e.read, http.MethodPost, "/run/nope/stop", ""), http.StatusNotFound, "unknown_run")
	e.want(t, e.do("", http.MethodGet, "/run/nope", ""), http.StatusUnauthorized, "")
	e.want(t, e.do(e.read, http.MethodPost, "/run/nope", ""), http.StatusMethodNotAllowed, "method_not_allowed")
	e.want(t, e.do(e.read, http.MethodGet, "/run/nope?since=abc", ""), http.StatusBadRequest, "invalid_request")

	// The body limit and the unknown fields of the start endpoints. Whitespace after the document is fine and
	// gets as far as the topic and the cast; a second document is a bad request.
	w := e.do(e.write, http.MethodPost, "/stuhkreis/start", `{"cast_id":"x","topic_id":"1","locale":"de","max_turns":4}`+"  ")
	if code := beyondCode(t, w); code == "invalid_request" {
		t.Fatalf("trailing whitespace must not be a bad request: %s", w.Body.String())
	}
	e.want(t, e.do(e.write, http.MethodPost, "/stuhkreis/start", `{"cast_id":"x","topic_id":"1","locale":"de","max_turns":4}`+`{"a":1}`), http.StatusBadRequest, "invalid_request")
}

func TestBeyondModelEndpoints(t *testing.T) {
	e := beyondFixture(t)
	e.want(t, e.do(e.write, http.MethodGet, "/model", ""), http.StatusForbidden, "admin_required")
	e.want(t, e.do(e.admin, http.MethodPost, "/model", `{}`), http.StatusMethodNotAllowed, "method_not_allowed")
	answer := beyondDecodeBody[beyondModels](t, e.do(e.admin, http.MethodGet, "/model", ""))
	if answer.Default.Model != "main-model" || answer.Choice.Model != "" || answer.Fallback {
		t.Fatalf("models = %+v", answer)
	}
	e.want(t, e.do(e.admin, http.MethodPut, "/model", `{"provider":"nope","model":"x"}`), http.StatusUnprocessableEntity, "model_unavailable")
	e.want(t, e.do(e.admin, http.MethodPut, "/model", `{"provider":"","model":"`+strings.Repeat("x", 300)+`"}`), http.StatusBadRequest, "invalid_request")
	e.want(t, e.do(e.admin, http.MethodPut, "/model", `{"provider":"","model":"other-model","extra":1}`), http.StatusBadRequest, "invalid_request")

	e.want(t, e.do(e.admin, http.MethodPut, "/model", `{"provider":"","model":"other-model"}`), http.StatusOK, "")
	if e.s.ConfigSnapshot().Beyond.Model != "other-model" {
		t.Fatalf("the running configuration was not updated: %+v", e.s.ConfigSnapshot().Beyond)
	}
	data, err := os.ReadFile(e.s.Cfg.ConfigPath)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(data), "other-model") {
		t.Fatalf("the config file does not carry the model: %s", data)
	}
}

func TestBeyondTopicWithoutText(t *testing.T) {
	e := beyondFixture(t)
	castID := e.cast(t)
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	i18n.Load(fstest.MapFS{
		"lang/desktop/en.json": &fstest.MapFile{Data: []byte(`{"desktop.app_beyond":"Beyond"}`)},
	}, logger)
	t.Cleanup(func() { i18n.Load(ui.Content, logger) })
	e.want(t, e.do(e.write, http.MethodPost, "/stuhkreis/start", `{"cast_id":"`+castID+`","topic_id":"1","locale":"de"}`), http.StatusNotFound, "unknown_topic")
	meta := beyondDecodeBody[beyondMeta](t, e.do(e.read, http.MethodGet, "/meta?locale=de", ""))
	if len(meta.Topics) != 10 || meta.Topics[0].Text != "" {
		t.Fatalf("topics = %+v", meta.Topics[0])
	}
}
