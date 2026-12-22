package agent

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"aurago/internal/llm"

	"github.com/sashabaranov/go-openai"
)

const (
	turnWireTestTask  = "Inspect the current state and tell me what is running."
	turnWireTestClock = "\n\n[Runtime clock: "
)

// turnWireRun is an ordinary web chat run on a route that needs reasoning
// continuation, so requests travel in the relocated layout.
func turnWireRun(t *testing.T, client llm.ChatClient, sessionID string) RunConfig {
	t.Helper()
	run := gameMakerCacheRun(t, &gameMakerCacheClient{})
	run.LLMClient = client
	run.SessionID = sessionID
	run.IsMission = false
	run.StableSystemPrompt = false
	run.PreserveReasoning = false
	run.MessageSource = "web_chat"
	run.Config.LLM.ProviderType = "deepseek"
	run.Config.LLM.Model = "deepseek-chat"
	return run
}

func turnWireRequest(run RunConfig) openai.ChatCompletionRequest {
	return openai.ChatCompletionRequest{Model: run.Config.LLM.Model, Messages: []openai.ChatCompletionMessage{
		{Role: "user", Content: "Good morning."},
		{Role: "assistant", Content: "Good morning. How can I help?"},
		{Role: "user", Content: turnWireTestTask},
	}}
}

func turnWireJSON(t *testing.T, messages []openai.ChatCompletionMessage) string {
	t.Helper()
	var out strings.Builder
	for _, message := range messages {
		data, err := json.Marshal(message)
		if err != nil {
			t.Fatal(err)
		}
		out.Write(data)
		out.WriteByte('\n')
	}
	return out.String()
}

// logPrefixShare reports how much of a request repeats the previous one byte
// for byte, which is what a provider prefix cache can reuse.
func logPrefixShare(t *testing.T, requests []openai.ChatCompletionRequest) {
	t.Helper()
	for i := 1; i < len(requests); i++ {
		previous, current := turnWireJSON(t, requests[i-1].Messages), turnWireJSON(t, requests[i].Messages)
		common := 0
		for common < len(previous) && common < len(current) && previous[common] == current[common] {
			common++
		}
		t.Logf("request %d: %d of %d bytes are a common prefix with request %d (%.1f%%)",
			i+1, common, len(current), i, 100*float64(common)/float64(len(current)))
	}
}

func turnBlocks(req openai.ChatCompletionRequest) []int {
	var found []int
	for i, message := range req.Messages {
		if i > 0 && message.Role == openai.ChatMessageRoleSystem && llm.IsTurnContextText(message.Content) {
			found = append(found, i)
		}
	}
	return found
}

func turnNowOf(t *testing.T, block string) time.Time {
	t.Helper()
	index := strings.LastIndex(block, "\n# NOW\n")
	if index < 0 {
		t.Fatalf("turn block carries no time:\n%s", block)
	}
	at, err := time.Parse(time.RFC3339, strings.TrimSpace(block[index+len("\n# NOW\n"):]))
	if err != nil {
		t.Fatalf("turn time: %v", err)
	}
	return at
}

func clockOf(t *testing.T, content string) time.Time {
	t.Helper()
	index := strings.LastIndex(content, turnWireTestClock)
	if index < 0 || !strings.HasSuffix(content, "]") {
		t.Fatalf("message does not end with a clock line: %q", content)
	}
	at, err := time.Parse(time.RFC3339, strings.TrimSuffix(content[index+len(turnWireTestClock):], "]"))
	if err != nil {
		t.Fatalf("clock: %v", err)
	}
	return at
}

func TestTurnWireLoopPrefixEndsAtNewMessages(t *testing.T) {
	client := &gameMakerCacheClient{delayFirst: true, circuitBreakerSequenceClient: circuitBreakerSequenceClient{responses: []openai.ChatCompletionResponse{
		gameMakerCacheToolResponse("first", "status"), gameMakerCacheToolResponse("second", "details"), gameMakerCacheFinalResponse(),
	}}}
	run := turnWireRun(t, client, "turn-wire-loop")
	var saved []openai.ChatCompletionMessage
	run.Checkpoint = func(messages []openai.ChatCompletionMessage) error {
		saved = append([]openai.ChatCompletionMessage(nil), messages...)
		return nil
	}
	if _, err := ExecuteAgentLoop(context.Background(), turnWireRequest(run), run, false, NoopBroker{}); err != nil {
		t.Fatalf("loop: %v", err)
	}
	if len(client.requests) != 3 {
		t.Fatalf("requests=%d, want 3", len(client.requests))
	}
	logPrefixShare(t, client.requests)

	first := client.requests[0]
	blocks := turnBlocks(first)
	if len(blocks) != 1 || blocks[0] != len(first.Messages)-2 {
		t.Fatalf("turn block positions %v in %d messages, want directly before the task", blocks, len(first.Messages))
	}
	now := turnNowOf(t, first.Messages[blocks[0]].Content)
	for i := 1; i < len(client.requests); i++ {
		previous, current := client.requests[i-1], client.requests[i]
		if len(current.Messages) <= len(previous.Messages) || !reflect.DeepEqual(current.Messages[:len(previous.Messages)], previous.Messages) {
			t.Fatalf("request %d rewrote the previous prefix", i+1)
		}
		if !reflect.DeepEqual(current.Tools, previous.Tools) {
			t.Fatalf("request %d changed the tool schemas", i+1)
		}
		if len(turnBlocks(current)) != 1 {
			t.Fatalf("request %d has %d turn blocks", i+1, len(turnBlocks(current)))
		}
		if at := clockOf(t, current.Messages[len(current.Messages)-1].Content); !at.After(now) {
			t.Fatalf("request %d: current time %s is not later than the turn start %s", i+1, at, now)
		}
	}
	reasoning := 0
	for _, message := range client.requests[2].Messages {
		if len(message.ToolCalls) > 0 && message.ReasoningContent != "" {
			reasoning++
		}
	}
	if reasoning != 2 {
		t.Fatalf("request 3 replays reasoning on %d tool calls, want 2", reasoning)
	}
	for i, message := range saved {
		if i > 0 && (llm.IsTurnContextText(message.Content) || strings.Contains(message.Content, turnWireTestClock)) {
			t.Fatalf("checkpoint message %d carries wire-only content: %q", i, message.Content)
		}
	}
}

func TestTurnWireStableHalfSurvivesToolError(t *testing.T) {
	failing := gameMakerCacheToolResponse("failing", "status")
	failing.Choices[0].Message.ToolCalls[0].Function = openai.FunctionCall{Name: "execute_python", Arguments: `{"code":"raise SystemExit(1)"}`}
	client := &gameMakerCacheClient{delayFirst: true, circuitBreakerSequenceClient: circuitBreakerSequenceClient{responses: []openai.ChatCompletionResponse{
		failing, gameMakerCacheToolResponse("second", "status"), gameMakerCacheFinalResponse(),
	}}}
	run := turnWireRun(t, client, "turn-wire-error")
	run.Config.Agent.AllowPython = true
	run.AllowedTools = append(run.AllowedTools, "execute_python")
	run.NativeToolSchemas = append(run.NativeToolSchemas, openai.Tool{Type: openai.ToolTypeFunction, Function: &openai.FunctionDefinition{
		Name: "execute_python", Description: "Run Python code.", Parameters: map[string]any{"type": "object", "properties": map[string]any{"code": map[string]any{"type": "string"}}},
	}})
	run.ExecutionHooks = &ExecutionHooks{HandleTool: func(_ context.Context, call ToolCall) (string, bool) {
		if call.Action != "execute_python" {
			return "", false
		}
		return "Tool Output: [EXECUTION ERROR] boom", true
	}}
	if _, err := ExecuteAgentLoop(context.Background(), turnWireRequest(run), run, false, NoopBroker{}); err != nil {
		t.Fatalf("loop: %v", err)
	}
	if len(client.requests) != 3 {
		t.Fatalf("requests=%d, want 3", len(client.requests))
	}
	logPrefixShare(t, client.requests)

	first := client.requests[0]
	blocks := turnBlocks(first)
	if len(blocks) != 1 {
		t.Fatalf("turn blocks: %v", blocks)
	}
	at := blocks[0]
	for i := 1; i < len(client.requests); i++ {
		current := client.requests[i]
		if current.Messages[0].Content != first.Messages[0].Content {
			t.Fatalf("request %d rewrote message 0", i+1)
		}
		if got := turnBlocks(current); len(got) != 1 || got[0] != at {
			t.Fatalf("request %d turn blocks %v, want %d", i+1, got, at)
		}
		if !reflect.DeepEqual(current.Messages[:at], first.Messages[:at]) {
			t.Fatalf("request %d rewrote the history before the turn block", i+1)
		}
	}
	if strings.Contains(first.Messages[at].Content, "# ERROR RECOVERY CODEX") {
		t.Fatal("the first request is not in an error state")
	}
	if !strings.Contains(client.requests[1].Messages[at].Content, "# ERROR RECOVERY CODEX") {
		t.Fatal("the failing tool call did not reach the turn block")
	}
	if strings.Contains(client.requests[1].Messages[0].Content, "# ERROR RECOVERY CODEX") {
		t.Fatal("error guidance is part of message 0")
	}
}

// turnWireScriptClient answers each call from a script, including errors.
type turnWireScriptClient struct {
	gameMakerCacheClient
	steps []func() (openai.ChatCompletionResponse, error)
}

func (c *turnWireScriptClient) CreateChatCompletion(_ context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
	data, err := json.Marshal(req)
	if err != nil {
		return openai.ChatCompletionResponse{}, err
	}
	var snapshot openai.ChatCompletionRequest
	if err := json.Unmarshal(data, &snapshot); err != nil {
		return openai.ChatCompletionResponse{}, err
	}
	c.requests = append(c.requests, snapshot)
	if len(c.requests) > len(c.steps) {
		return openai.ChatCompletionResponse{}, errors.New("unexpected extra model round")
	}
	return c.steps[len(c.requests)-1]()
}

func turnWireAnswer(response openai.ChatCompletionResponse) func() (openai.ChatCompletionResponse, error) {
	return func() (openai.ChatCompletionResponse, error) { return response, nil }
}

// turnWireStream replays one response as a stream.
type turnWireStream struct {
	chunks []openai.ChatCompletionStreamResponse
}

func (s *turnWireStream) Recv() (openai.ChatCompletionStreamResponse, error) {
	if len(s.chunks) == 0 {
		return openai.ChatCompletionStreamResponse{}, io.EOF
	}
	chunk := s.chunks[0]
	s.chunks = s.chunks[1:]
	return chunk, nil
}

func (s *turnWireStream) Close() error { return nil }

func (c *turnWireScriptClient) CreateChatCompletionStream(ctx context.Context, req openai.ChatCompletionRequest) (llm.CompletionStream, error) {
	response, err := c.CreateChatCompletion(ctx, req)
	if err != nil {
		return nil, err
	}
	message := response.Choices[0].Message
	calls := append([]openai.ToolCall(nil), message.ToolCalls...)
	for i := range calls {
		index := i
		calls[i].Index = &index
	}
	return &turnWireStream{chunks: []openai.ChatCompletionStreamResponse{{Choices: []openai.ChatCompletionStreamChoice{{
		Delta:        openai.ChatCompletionStreamChoiceDelta{Role: message.Role, Content: message.Content, ReasoningContent: message.ReasoningContent, ToolCalls: calls},
		FinishReason: response.Choices[0].FinishReason,
	}}}}}, nil
}

func TestTurnWireRetriesDoNotPersist(t *testing.T) {
	t.Run("sync", func(t *testing.T) { testTurnWireRetries(t, false) })
	t.Run("stream", func(t *testing.T) { testTurnWireRetries(t, true) })
}

func testTurnWireRetries(t *testing.T, stream bool) {
	empty := openai.ChatCompletionResponse{Choices: []openai.ChatCompletionChoice{{Message: openai.ChatCompletionMessage{Role: "assistant"}, FinishReason: openai.FinishReasonStop}}}
	client := &turnWireScriptClient{steps: []func() (openai.ChatCompletionResponse, error){
		turnWireAnswer(gameMakerCacheToolResponse("first", "status")),
		func() (openai.ChatCompletionResponse, error) {
			return openai.ChatCompletionResponse{}, &openai.APIError{HTTPStatusCode: 422, Message: "status code: 422 unprocessable entity"}
		},
		turnWireAnswer(empty),
		turnWireAnswer(gameMakerCacheFinalResponse()),
	}}
	run := turnWireRun(t, client, fmt.Sprintf("turn-wire-retries-%v", stream))
	logDir := t.TempDir()
	run.Config.Logging.LogDir = logDir
	run.Config.Logging.EnablePromptLog = true
	var checkpoints [][]openai.ChatCompletionMessage
	run.Checkpoint = func(messages []openai.ChatCompletionMessage) error {
		checkpoints = append(checkpoints, append([]openai.ChatCompletionMessage(nil), messages...))
		return nil
	}
	if _, err := ExecuteAgentLoop(context.Background(), turnWireRequest(run), run, stream, NoopBroker{}); err != nil {
		t.Fatalf("loop: %v", err)
	}
	if len(client.requests) != 4 {
		t.Fatalf("requests=%d, want tool round, 422, empty and answer", len(client.requests))
	}
	for i, req := range client.requests {
		blocks := turnBlocks(req)
		if len(blocks) != 1 {
			t.Fatalf("request %d has %d turn blocks", i+1, len(blocks))
		}
		clocks := 0
		for _, message := range req.Messages[1:] {
			clocks += strings.Count(message.Content, "\n# NOW\n")
		}
		if clocks != 1 {
			t.Fatalf("request %d states the turn time %d times", i+1, clocks)
		}
		if i > 0 {
			clockOf(t, req.Messages[len(req.Messages)-1].Content)
		}
	}
	for n, saved := range checkpoints {
		for i, message := range saved {
			if i > 0 && (llm.IsTurnContextText(message.Content) || strings.Contains(message.Content, turnWireTestClock)) {
				t.Fatalf("checkpoint %d message %d carries wire-only content: %q", n, i, message.Content)
			}
		}
	}
	stored, err := run.ShortTermMem.GetSessionMessages(run.SessionID)
	if err != nil {
		t.Fatal(err)
	}
	for _, message := range stored {
		if strings.Contains(message.Content, "# TURN CONTEXT") || strings.Contains(message.Content, "[Runtime clock:") {
			t.Fatalf("database carries wire-only content: %q", message.Content)
		}
	}
	if len(stored) == 0 {
		t.Fatal("the database check saw no message")
	}
	for _, message := range run.HistoryManager.Get() {
		if strings.Contains(message.Content, "# TURN CONTEXT") || strings.Contains(message.Content, "[Runtime clock:") {
			t.Fatalf("history carries wire-only content: %q", message.Content)
		}
	}

	file, err := os.Open(filepath.Join(logDir, "prompts.log"))
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	scanner := bufio.NewScanner(file)
	scanner.Buffer(make([]byte, 0, 1<<20), 1<<24)
	logged := 0
	for scanner.Scan() {
		var entry struct {
			Messages []openai.ChatCompletionMessage `json:"messages"`
		}
		if err := json.Unmarshal(scanner.Bytes(), &entry); err != nil {
			t.Fatal(err)
		}
		if logged >= len(client.requests) || turnWireJSON(t, entry.Messages) != turnWireJSON(t, client.requests[logged].Messages) {
			t.Fatalf("prompt log entry %d differs from the sent request", logged+1)
		}
		logged++
	}
	if err := scanner.Err(); err != nil || logged != len(client.requests) {
		t.Fatalf("logged=%d sent=%d err=%v", logged, len(client.requests), err)
	}
}
