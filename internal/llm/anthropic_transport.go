package llm

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"

	openai "github.com/sashabaranov/go-openai"
)

type thinkingCallbackContextKey struct{}

var cbCtxKey = thinkingCallbackContextKey{}

func WithThinkingCallback(ctx context.Context, cb func(content, state string)) context.Context {
	return context.WithValue(ctx, cbCtxKey, cb)
}

const anthropicAPIVersion = "2023-06-01"
const anthropicDefaultMaxTokens = 8192
const maxThinkingBudget = 32000

// anthropicTransport is an http.RoundTripper that translates OpenAI-format
// chat completion requests into the Anthropic Messages API format and maps
// responses back. This allows the go-openai client to talk directly to
// api.anthropic.com without any changes to the agent loop, tool dispatch,
// or streaming assembly.
//
// Pattern: same as miniMaxTransport in client.go — intercept in-flight,
// translate bidirectionally, zero blast radius.
type anthropicTransport struct {
	base             http.RoundTripper
	ThinkingCallback func(content, state string)
	thinkingCfg      anthropicThinkingConfig
}

type anthropicThinkingConfig struct {
	Enabled        bool
	BudgetTokens   int
	ModelAllowlist []string
}

func (c anthropicThinkingConfig) enabledForModel(model string) bool {
	if !c.Enabled {
		return false
	}

	lower := strings.ToLower(strings.TrimSpace(model))
	if lower == "" {
		return false
	}

	// Explicit allowlist: treat entries as exact matches or prefixes.
	if len(c.ModelAllowlist) > 0 {
		for _, entry := range c.ModelAllowlist {
			p := strings.ToLower(strings.TrimSpace(entry))
			if p == "" {
				continue
			}
			if strings.HasSuffix(p, "*") {
				p = strings.TrimSuffix(p, "*")
				if p != "" && strings.HasPrefix(lower, p) {
					return true
				}
				continue
			}
			if lower == p || strings.HasPrefix(lower, p) {
				return true
			}
		}
		return false
	}

	return anthropicFeaturesForModel(lower).thinking
}

// ---------------------------------------------------------------------------
// Anthropic API types (request)
// ---------------------------------------------------------------------------

type anthropicRequest struct {
	Model         string               `json:"model"`
	MaxTokens     int                  `json:"max_tokens"`
	System        any                  `json:"system,omitempty"` // string or []anthropicContentBlock
	Messages      []anthropicMessage   `json:"messages"`
	Stream        bool                 `json:"stream,omitempty"`
	Temperature   *float32             `json:"temperature,omitempty"`
	TopP          *float32             `json:"top_p,omitempty"`
	StopSequences []string             `json:"stop_sequences,omitempty"`
	Tools         []anthropicToolDef   `json:"tools,omitempty"`
	ToolChoice    *anthropicToolChoice `json:"tool_choice,omitempty"`
	Metadata      *anthropicMetadata   `json:"metadata,omitempty"`
	Thinking      *anthropicThinking   `json:"thinking,omitempty"`
}

type anthropicThinking struct {
	Type         string `json:"type"`
	BudgetTokens int    `json:"budget_tokens,omitempty"`
}

type anthropicCacheControl struct {
	Type string `json:"type"`
}

type anthropicMessage struct {
	Role    string `json:"role"`
	Content any    `json:"content"` // string or []anthropicContentBlock
}

type anthropicContentBlock struct {
	native json.RawMessage

	Type         string                 `json:"type"`
	Text         string                 `json:"text,omitempty"`
	CacheControl *anthropicCacheControl `json:"cache_control,omitempty"`

	// tool_use
	ID    string          `json:"id,omitempty"`
	Name  string          `json:"name,omitempty"`
	Input json.RawMessage `json:"input,omitempty"`

	// tool_result
	ToolUseID string `json:"tool_use_id,omitempty"`
	Content   any    `json:"content,omitempty"` // string or []anthropicContentBlock
	IsError   *bool  `json:"is_error,omitempty"`

	// image
	Source *anthropicImageSource `json:"source,omitempty"`
}

type anthropicImageSource struct {
	Type      string `json:"type"`                 // "base64" or "url"
	MediaType string `json:"media_type,omitempty"` // "image/png", "image/jpeg", etc.
	Data      string `json:"data,omitempty"`       // base64-encoded bytes (type="base64")
	URL       string `json:"url,omitempty"`        // external URL (type="url")
}

type anthropicToolDef struct {
	Name         string                 `json:"name"`
	Description  string                 `json:"description,omitempty"`
	InputSchema  json.RawMessage        `json:"input_schema"`
	CacheControl *anthropicCacheControl `json:"cache_control,omitempty"`
}

type anthropicToolChoice struct {
	Type string `json:"type"`           // "auto", "any", "none", "tool"
	Name string `json:"name,omitempty"` // for type="tool"
}

type anthropicMetadata struct {
	UserID string `json:"user_id,omitempty"`
}

// ---------------------------------------------------------------------------
// Anthropic API types (response)
// ---------------------------------------------------------------------------

type anthropicResponse struct {
	ID           string                   `json:"id"`
	Type         string                   `json:"type"`
	Role         string                   `json:"role"`
	Content      []anthropicResponseBlock `json:"content"`
	Model        string                   `json:"model"`
	StopReason   string                   `json:"stop_reason"`
	StopSequence *string                  `json:"stop_sequence"`
	Usage        anthropicUsage           `json:"usage"`
}

type anthropicResponseBlock struct {
	native json.RawMessage

	Type     string                    `json:"type"`
	Text     string                    `json:"text,omitempty"`
	ID       string                    `json:"id,omitempty"`
	Name     string                    `json:"name,omitempty"`
	Input    json.RawMessage           `json:"input,omitempty"`
	Thinking *anthropicThinkingContent `json:"thinking,omitempty"`
}

type anthropicThinkingContent struct {
	Type     string `json:"type"`
	Thinking string `json:"thinking,omitempty"`
}

type anthropicUsage struct {
	InputTokens      int  `json:"input_tokens"`
	OutputTokens     int  `json:"output_tokens"`
	CacheReadTokens  *int `json:"cache_read_input_tokens,omitempty"`
	CacheWriteTokens *int `json:"cache_creation_input_tokens,omitempty"`
	inputPresent     bool
	outputPresent    bool
}

func (u *anthropicUsage) UnmarshalJSON(data []byte) error {
	type plain anthropicUsage
	var decoded plain
	if err := json.Unmarshal(data, &decoded); err != nil {
		return err
	}
	var fields struct {
		Input  *int `json:"input_tokens"`
		Output *int `json:"output_tokens"`
	}
	if err := json.Unmarshal(data, &fields); err != nil {
		return err
	}
	*u = anthropicUsage(decoded)
	u.inputPresent, u.outputPresent = fields.Input != nil, fields.Output != nil
	return nil
}

func (u anthropicUsage) openAI() openaiUsage {
	in := u.InputTokens
	var details *openaiPromptUsage
	if u.CacheReadTokens != nil {
		in += *u.CacheReadTokens
		details = &openaiPromptUsage{CachedTokens: u.CacheReadTokens}
	}
	if u.CacheWriteTokens != nil {
		in += *u.CacheWriteTokens
	}
	return openaiUsage{PromptTokens: in, CompletionTokens: u.OutputTokens, TotalTokens: in + u.OutputTokens, PromptTokensDetails: details, CacheWriteTokens: u.CacheWriteTokens,
		omitInput: !u.inputPresent && u.InputTokens == 0, omitOutput: !u.outputPresent && u.OutputTokens == 0}
}

// ---------------------------------------------------------------------------
// Anthropic SSE event types (streaming)
// ---------------------------------------------------------------------------

type anthropicStreamMessageStart struct {
	Type    string            `json:"type"`
	Message anthropicResponse `json:"message"`
}

type anthropicStreamContentBlockStart struct {
	Type         string                 `json:"type"`
	Index        int                    `json:"index"`
	ContentBlock anthropicResponseBlock `json:"content_block"`
}

type anthropicStreamContentBlockDelta struct {
	Type  string                   `json:"type"`
	Index int                      `json:"index"`
	Delta anthropicStreamDeltaBody `json:"delta"`
}

type anthropicStreamDeltaBody struct {
	Type        string `json:"type"`
	Text        string `json:"text,omitempty"`
	PartialJSON string `json:"partial_json,omitempty"`
	Thinking    string `json:"thinking,omitempty"`
	Signature   string `json:"signature,omitempty"`
}

type anthropicStreamMessageDelta struct {
	Type  string `json:"type"`
	Delta struct {
		StopReason   string  `json:"stop_reason"`
		StopSequence *string `json:"stop_sequence"`
	} `json:"delta"`
	Usage *anthropicUsage `json:"usage,omitempty"`
}

type anthropicStreamError struct {
	Type  string `json:"type"`
	Error struct {
		Type    string `json:"type"`
		Message string `json:"message"`
	} `json:"error"`
}

// ---------------------------------------------------------------------------
// OpenAI types used for serialization (request-side)
// ---------------------------------------------------------------------------

type openaiRequest struct {
	Model               string            `json:"model"`
	Messages            []json.RawMessage `json:"messages"`
	Stream              bool              `json:"stream"`
	Temperature         *float32          `json:"temperature,omitempty"`
	TopP                *float32          `json:"top_p,omitempty"`
	MaxTokens           int               `json:"max_tokens,omitempty"`
	MaxCompletionTokens int               `json:"max_completion_tokens,omitempty"`
	ResponseFormat      json.RawMessage   `json:"response_format,omitempty"`
	Stop                any               `json:"stop,omitempty"`
	Tools               []json.RawMessage `json:"tools,omitempty"`
	ToolChoice          any               `json:"tool_choice,omitempty"`
	User                string            `json:"user,omitempty"`
	FrequencyPenalty    float32           `json:"frequency_penalty,omitempty"`
	PresencePenalty     float32           `json:"presence_penalty,omitempty"`
}

type openaiMessage struct {
	Reasoning string `json:"reasoning_content,omitempty"`

	Role       string           `json:"role"`
	Content    any              `json:"content"` // string or []openaiContentPart
	ToolCalls  []openaiToolCall `json:"tool_calls,omitempty"`
	ToolCallID string           `json:"tool_call_id,omitempty"`
	Name       string           `json:"name,omitempty"`
}

type openaiContentPart struct {
	Type     string          `json:"type"`
	Text     string          `json:"text,omitempty"`
	ImageURL *openaiImageURL `json:"image_url,omitempty"`
}

type openaiImageURL struct {
	URL    string `json:"url"`
	Detail string `json:"detail,omitempty"`
}

type openaiToolCall struct {
	ID       string           `json:"id"`
	Type     string           `json:"type"`
	Function openaiToolCallFn `json:"function"`
	Index    *int             `json:"index,omitempty"`
}

type openaiToolCallFn struct {
	Name      string `json:"name"`
	Arguments string `json:"arguments"`
}

type openaiToolDef struct {
	Type     string         `json:"type"`
	Function openaiFunction `json:"function"`
}

type openaiFunction struct {
	Name        string          `json:"name"`
	Description string          `json:"description,omitempty"`
	Parameters  json.RawMessage `json:"parameters,omitempty"`
}

// ---------------------------------------------------------------------------
// OpenAI types used for serialization (response-side)
// ---------------------------------------------------------------------------

type openaiResponse struct {
	ID      string         `json:"id"`
	Object  string         `json:"object"`
	Created int64          `json:"created"`
	Model   string         `json:"model"`
	Choices []openaiChoice `json:"choices"`
	Usage   openaiUsage    `json:"usage"`
}

type openaiChoice struct {
	Index        int               `json:"index"`
	Message      openaiRespMessage `json:"message,omitempty"`
	Delta        *openaiRespDelta  `json:"delta,omitempty"`
	FinishReason *string           `json:"finish_reason"`
}

type openaiRespMessage struct {
	Role      string           `json:"role"`
	Content   string           `json:"content"`
	ToolCalls []openaiToolCall `json:"tool_calls,omitempty"`
	Reasoning string           `json:"reasoning_content,omitempty"`
}

type openaiRespDelta struct {
	Reasoning string `json:"reasoning_content,omitempty"`

	Role      string           `json:"role,omitempty"`
	Content   string           `json:"content,omitempty"`
	ToolCalls []openaiToolCall `json:"tool_calls,omitempty"`
}

type openaiUsage struct {
	PromptTokens        int                `json:"prompt_tokens"`
	CompletionTokens    int                `json:"completion_tokens"`
	TotalTokens         int                `json:"total_tokens"`
	PromptTokensDetails *openaiPromptUsage `json:"prompt_tokens_details,omitempty"`
	CacheWriteTokens    *int               `json:"cache_creation_input_tokens,omitempty"`
	omitInput           bool
	omitOutput          bool
}

func (u openaiUsage) MarshalJSON() ([]byte, error) {
	type plain openaiUsage
	if !u.omitInput && !u.omitOutput {
		return json.Marshal(plain(u))
	}
	in, out, total := &u.PromptTokens, &u.CompletionTokens, &u.TotalTokens
	if u.omitInput {
		in, total = nil, nil
	}
	if u.omitOutput {
		out, total = nil, nil
	}
	return json.Marshal(struct {
		Input   *int               `json:"prompt_tokens,omitempty"`
		Output  *int               `json:"completion_tokens,omitempty"`
		Total   *int               `json:"total_tokens,omitempty"`
		Details *openaiPromptUsage `json:"prompt_tokens_details,omitempty"`
		Writes  *int               `json:"cache_creation_input_tokens,omitempty"`
	}{in, out, total, u.PromptTokensDetails, u.CacheWriteTokens})
}

type openaiPromptUsage struct {
	CachedTokens *int `json:"cached_tokens,omitempty"`
}

type openaiStreamChunk struct {
	ID      string         `json:"id"`
	Object  string         `json:"object"`
	Created int64          `json:"created"`
	Model   string         `json:"model"`
	Choices []openaiChoice `json:"choices"`
	Usage   *openaiUsage   `json:"usage,omitempty"`
}

// ---------------------------------------------------------------------------
// RoundTrip — main entry point
// ---------------------------------------------------------------------------

func (t *anthropicTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	// Only intercept chat completion requests; pass everything else through.
	if req.Body == nil || req.Method != http.MethodPost ||
		!strings.HasSuffix(req.URL.Path, "/chat/completions") {
		return t.baseTransport().RoundTrip(req)
	}

	body, err := io.ReadAll(req.Body)
	req.Body.Close()
	if err != nil {
		return nil, fmt.Errorf("anthropic transport: read body: %w", err)
	}

	var oaiReq openaiRequest
	if err := json.Unmarshal(body, &oaiReq); err != nil {
		return nil, fmt.Errorf("anthropic transport: unmarshal request: %w", err)
	}

	antReq, err := translateOpenAIToAnthropic(oaiReq, t.thinkingCfg)
	if err != nil {
		return nil, fmt.Errorf("anthropic transport: translate request: %w", &LLMError{Category: ErrCategoryNonRetryableConfig, Message: err.Error()})
	}

	antBody, err := json.Marshal(antReq)
	if err != nil {
		return nil, fmt.Errorf("anthropic transport: marshal anthropic request: %w", err)
	}

	// Rewrite the request for the Anthropic API.
	clone := req.Clone(req.Context())

	// Rewrite /chat/completions → /messages (Anthropic Messages API path).
	// Also ensure /v1/ is present: base URLs like https://api.z.ai/api/anthropic
	// (without /v1) cause go-openai to produce a bare /chat/completions path,
	// which would land on /messages instead of the required /v1/messages.
	newPath := strings.Replace(clone.URL.Path, "/chat/completions", "/messages", 1)
	if !strings.HasSuffix(newPath, "/v1/messages") && strings.HasSuffix(newPath, "/messages") {
		newPath = newPath[:len(newPath)-len("/messages")] + "/v1/messages"
	}
	clone.URL.Path = newPath

	clone.Body = io.NopCloser(bytes.NewReader(antBody))
	clone.ContentLength = int64(len(antBody))
	clone.Header = req.Header.Clone()

	// Auth: set x-api-key (official Anthropic API) while also keeping the
	// Authorization: Bearer header intact. Anthropic-compatible proxies such as
	// z.ai require Bearer auth whereas api.anthropic.com uses x-api-key;
	// sending both headers satisfies either side without any config change.
	if auth := clone.Header.Get("Authorization"); auth != "" {
		apiKey := strings.TrimPrefix(auth, "Bearer ")
		clone.Header.Set("x-api-key", apiKey)
		// Authorization header is intentionally kept for proxy compatibility.
	}
	clone.Header.Set("anthropic-version", anthropicAPIVersion)
	clone.Header.Set("Content-Type", "application/json")

	resp, err := t.baseTransport().RoundTrip(clone)
	if err != nil {
		return nil, err
	}

	// Error responses: wrap in OpenAI-style error JSON.
	if resp.StatusCode >= 400 {
		return translateAnthropicError(resp)
	}

	if oaiReq.Stream {
		thinkingCB, _ := req.Context().Value(cbCtxKey).(func(content, state string))
		return translateAnthropicStream(resp, oaiReq.Model, thinkingCB)
	}
	return translateAnthropicResponse(resp)
}

func (t *anthropicTransport) baseTransport() http.RoundTripper {
	if t.base != nil {
		return t.base
	}
	return http.DefaultTransport
}

// ---------------------------------------------------------------------------
// Request translation: OpenAI → Anthropic
// ---------------------------------------------------------------------------

func translateOpenAIToAnthropic(oai openaiRequest, thinkingCfg anthropicThinkingConfig) (anthropicRequest, error) {
	ant := anthropicRequest{
		Model:       oai.Model,
		Stream:      oai.Stream,
		Temperature: oai.Temperature,
		TopP:        oai.TopP,
	}
	if oai.MaxTokens < 0 || oai.MaxCompletionTokens < 0 {
		return ant, fmt.Errorf("output token limits must not be negative")
	}
	if oai.MaxTokens > 0 && oai.MaxCompletionTokens > 0 && oai.MaxTokens != oai.MaxCompletionTokens {
		return ant, fmt.Errorf("conflicting max_tokens and max_completion_tokens")
	}
	// max_tokens is required by Anthropic; never replace an explicit positive cap.
	if oai.MaxCompletionTokens > 0 {
		ant.MaxTokens = oai.MaxCompletionTokens
	} else if oai.MaxTokens > 0 {
		ant.MaxTokens = oai.MaxTokens
	} else {
		ant.MaxTokens = anthropicDefaultMaxTokens
	}
	if raw := bytes.TrimSpace(oai.ResponseFormat); len(raw) > 0 && !bytes.Equal(raw, []byte("null")) {
		var format struct {
			Type string `json:"type"`
		}
		if err := json.Unmarshal(raw, &format); err != nil || format.Type != "text" {
			return ant, fmt.Errorf("unsupported response_format: the Anthropic bridge supports text output only")
		}
	}

	// stop → stop_sequences (Anthropic only accepts an array)
	ant.StopSequences = translateStopSequences(oai.Stop)

	// tools
	if len(oai.Tools) > 0 {
		tools, err := translateTools(oai.Tools)
		if err != nil {
			return ant, fmt.Errorf("translate tools: %w", err)
		}
		ant.Tools = tools
	}

	// tool_choice
	if oai.ToolChoice != nil {
		tc, err := translateToolChoice(oai.ToolChoice)
		if err != nil {
			return ant, fmt.Errorf("translate tool_choice: %w", err)
		}
		ant.ToolChoice = tc
	}
	features := anthropicFeaturesForModel(oai.Model)
	enabled := thinkingCfg.enabledForModel(oai.Model)
	forcedTool := ant.ToolChoice != nil && (ant.ToolChoice.Type == "any" || ant.ToolChoice.Type == "tool")
	if forcedTool && features.forbidForcedTools {
		return ant, fmt.Errorf("selected Anthropic model does not support forced tool_choice; use auto or none")
	}
	switch {
	case enabled && features.adaptive:
		ant.Thinking = &anthropicThinking{Type: "adaptive"}
	case enabled && !forcedTool && ant.MaxTokens > 1024:
		budget := thinkingCfg.BudgetTokens
		if budget <= 0 {
			budget = 10000
		}
		budget = max(1024, min(budget, maxThinkingBudget, ant.MaxTokens-1))
		ant.Thinking = &anthropicThinking{Type: "enabled", BudgetTokens: budget}
	case !enabled && features.defaultThinking:
		if !features.disableThinking {
			return ant, fmt.Errorf("selected Anthropic model cannot disable thinking; enable llm.anthropic_thinking and include the model in its allowlist, or select a model that supports thinking off")
		}
		ant.Thinking = &anthropicThinking{Type: "disabled"}
	}
	if ant.Thinking != nil && ant.Thinking.Type != "disabled" || features.fixedSampling {
		ant.Temperature, ant.TopP = nil, nil
	} else if ant.Temperature != nil {
		// Claude accepts either sampling control, never both.
		ant.TopP = nil
	}

	// user → metadata.user_id
	if oai.User != "" {
		ant.Metadata = &anthropicMetadata{UserID: oai.User}
	}

	// messages: extract the leading system run, convert tool results, merge consecutive users
	leading, messages, err := translateMessages(oai.Messages)
	if err != nil {
		return ant, fmt.Errorf("translate messages: %w", err)
	}
	if blocks := anthropicSystemBlocks(leading); len(blocks) > 0 {
		ant.System = blocks
	}
	ant.Messages = messages
	placeAnthropicMessageBreakpoints(&ant)

	return ant, nil
}

func translateStopSequences(stop any) []string {
	if stop == nil {
		return nil
	}
	switch v := stop.(type) {
	case string:
		if v != "" {
			return []string{v}
		}
	case []interface{}:
		var seqs []string
		for _, s := range v {
			if str, ok := s.(string); ok && str != "" {
				seqs = append(seqs, str)
			}
		}
		return seqs
	}
	return nil
}

func translateTools(rawTools []json.RawMessage) ([]anthropicToolDef, error) {
	var result []anthropicToolDef
	for _, raw := range rawTools {
		var oaiTool openaiToolDef
		if err := json.Unmarshal(raw, &oaiTool); err != nil {
			return nil, err
		}
		if oaiTool.Type != "function" || strings.TrimSpace(oaiTool.Function.Name) == "" {
			return nil, fmt.Errorf("Anthropic tools require a named function definition")
		}
		schema := bytes.TrimSpace(oaiTool.Function.Parameters)
		if len(schema) == 0 || bytes.Equal(schema, []byte("null")) {
			schema = json.RawMessage(`{"type":"object","properties":{}}`)
		}
		var shape struct {
			Type string `json:"type"`
		}
		if err := json.Unmarshal(schema, &shape); err != nil || shape.Type != "object" {
			return nil, fmt.Errorf("function parameters must be an object schema")
		}
		result = append(result, anthropicToolDef{
			Name:        oaiTool.Function.Name,
			Description: oaiTool.Function.Description,
			InputSchema: schema,
		})
	}
	if len(result) > 0 {
		result[len(result)-1].CacheControl = &anthropicCacheControl{Type: "ephemeral"}
	}
	return result, nil
}

func cacheableAnthropicSystem(system string) []anthropicContentBlock {
	if strings.TrimSpace(system) == "" {
		return nil
	}
	stable, turn, split := SplitTurnContext(system)
	if split && strings.TrimSpace(stable) == "" {
		return []anthropicContentBlock{{Type: "text", Text: system}}
	}
	blocks := []anthropicContentBlock{{Type: "text", Text: stable, CacheControl: &anthropicCacheControl{Type: "ephemeral"}}}
	if split {
		blocks = append(blocks, anthropicContentBlock{Type: "text", Text: turn})
	}
	return blocks
}

// anthropicSystemBlocks caches the first leading system message up to its turn
// context. All further leading text travels in one uncached block.
func anthropicSystemBlocks(leading []string) []anthropicContentBlock {
	if len(leading) == 0 {
		return nil
	}
	blocks := cacheableAnthropicSystem(leading[0])
	rest := strings.Join(leading[1:], "\n\n")
	if strings.TrimSpace(rest) == "" {
		return blocks
	}
	if last := len(blocks) - 1; last >= 0 && blocks[last].CacheControl == nil {
		blocks[last].Text += "\n\n" + rest
		return blocks
	}
	return append(blocks, anthropicContentBlock{Type: "text", Text: rest})
}

func translateToolChoice(tc any) (*anthropicToolChoice, error) {
	switch v := tc.(type) {
	case string:
		switch v {
		case "auto":
			return &anthropicToolChoice{Type: "auto"}, nil
		case "none":
			return &anthropicToolChoice{Type: "none"}, nil
		case "required":
			return &anthropicToolChoice{Type: "any"}, nil
		}
		return nil, fmt.Errorf("unsupported tool_choice value")
	case map[string]interface{}:
		typ, _ := v["type"].(string)
		switch typ {
		case "auto", "none", "any":
			return &anthropicToolChoice{Type: typ}, nil
		case "function":
			if function, ok := v["function"].(map[string]interface{}); ok {
				if name, ok := function["name"].(string); ok && strings.TrimSpace(name) != "" {
					return &anthropicToolChoice{Type: "tool", Name: name}, nil
				}
			}
		case "tool":
			if name, ok := v["name"].(string); ok && strings.TrimSpace(name) != "" {
				return &anthropicToolChoice{Type: "tool", Name: name}, nil
			}
		}
		return nil, fmt.Errorf("invalid tool_choice object")
	}
	return nil, fmt.Errorf("unsupported tool_choice shape")
}

// translateMessages returns the texts of the leading system run and the
// conversation. Later system messages stay in place as labelled user text.
func translateMessages(rawMsgs []json.RawMessage) ([]string, []anthropicMessage, error) {
	var leading []string
	var antMsgs []anthropicMessage
	inLeadingRun := true

	for _, raw := range rawMsgs {
		var msg openaiMessage
		if err := json.Unmarshal(raw, &msg); err != nil {
			return nil, nil, fmt.Errorf("unmarshal message: %w", err)
		}
		if msg.Role != "user" {
			if err := validateAnthropicTextContent(msg.Content); err != nil {
				return nil, nil, err
			}
		}
		isSystem := msg.Role == "system" || msg.Role == "developer"
		inLeadingRun = inLeadingRun && isSystem

		switch msg.Role {
		case "system", "developer":
			text := extractTextContent(msg.Content)
			switch {
			case strings.TrimSpace(text) == "":
			case inLeadingRun:
				leading = append(leading, text)
			default:
				block := anthropicContentBlock{Type: "text", Text: DemotedSystemText(text)}
				antMsgs = appendMergedMessage("user", []anthropicContentBlock{block}, antMsgs)
			}

		case "assistant":
			if len(msg.ToolCalls) > 0 || strings.HasPrefix(msg.Reasoning, anthropicReasoningPrefix) {
				// Assistant message with tool calls → Anthropic content blocks
				blocks := buildAssistantBlocks(msg)
				antMsgs = appendMergedMessage("assistant", blocks, antMsgs)
			} else {
				text := NeutralizeSystemNoticeLabels(extractTextContent(msg.Content))
				if text == "" {
					text = "\u200b" // Zero-Width Space: non-empty but invisible
				}
				antMsgs = appendMergedMessage("assistant", text, antMsgs)
			}

		case "tool":
			// OpenAI role="tool" → Anthropic role="user" with tool_result block
			block := anthropicContentBlock{
				Type:      "tool_result",
				ToolUseID: msg.ToolCallID,
				Content:   NeutralizeSystemNoticeLabels(extractTextContent(msg.Content)),
			}
			// Must merge into a user message
			antMsgs = appendToolResultBlock(block, antMsgs)

		case "user":
			content, err := translateUserContent(msg.Content)
			if err != nil {
				return nil, nil, err
			}
			switch value := content.(type) {
			case string:
				content = NeutralizeSystemNoticeLabels(value)
			case []anthropicContentBlock:
				for i := range value {
					value[i].Text = NeutralizeSystemNoticeLabels(value[i].Text)
				}
			}
			antMsgs = appendMergedMessage("user", content, antMsgs)
		default:
			return nil, nil, fmt.Errorf("unsupported message role for the Anthropic bridge")
		}
	}

	// Ensure conversation starts with "user" role (Anthropic requirement)
	if len(antMsgs) > 0 && antMsgs[0].Role == "assistant" {
		antMsgs = append([]anthropicMessage{{Role: "user", Content: " "}}, antMsgs...)
	}

	return leading, antMsgs, nil
}

func validateAnthropicTextContent(content any) error {
	switch value := content.(type) {
	case nil, string:
		return nil
	case []interface{}:
		for _, part := range value {
			block, ok := part.(map[string]interface{})
			if !ok || block["type"] != "text" {
				return fmt.Errorf("only text content is supported for this Anthropic message role")
			}
			if _, ok := block["text"].(string); !ok {
				return fmt.Errorf("text content must be a string")
			}
		}
		return nil
	default:
		return fmt.Errorf("unsupported Anthropic message content shape")
	}
}

// extractTextContent gets plain text from either a string or an array of content parts.
func extractTextContent(content any) string {
	if content == nil {
		return ""
	}
	switch v := content.(type) {
	case string:
		return v
	case []interface{}:
		var parts []string
		for _, part := range v {
			if m, ok := part.(map[string]interface{}); ok {
				if m["type"] == "text" {
					if text, ok := m["text"].(string); ok {
						parts = append(parts, text)
					}
				}
			}
		}
		return strings.Join(parts, "\n")
	}
	return fmt.Sprintf("%v", content)
}

func buildAssistantBlocks(msg openaiMessage) []anthropicContentBlock {
	var blocks []anthropicContentBlock
	for _, raw := range decodeAnthropicReasoning(msg.Reasoning) {
		blocks = append(blocks, anthropicContentBlock{native: raw})
	}

	// Add text content first if present
	text := NeutralizeSystemNoticeLabels(extractTextContent(msg.Content))
	if text != "" {
		blocks = append(blocks, anthropicContentBlock{Type: "text", Text: text})
	}

	// Convert tool calls to tool_use blocks
	for _, tc := range msg.ToolCalls {
		block := anthropicContentBlock{
			Type:  "tool_use",
			ID:    tc.ID,
			Name:  tc.Function.Name,
			Input: json.RawMessage(tc.Function.Arguments),
		}
		if len(block.Input) == 0 {
			block.Input = json.RawMessage("{}")
		}
		blocks = append(blocks, block)
	}

	return blocks
}

// appendMergedMessage appends a message, merging consecutive same-role messages.
// Anthropic forbids consecutive messages of the same role.
func appendMergedMessage(role string, content any, msgs []anthropicMessage) []anthropicMessage {
	if len(msgs) > 0 && msgs[len(msgs)-1].Role == role {
		// Merge into the last message
		last := &msgs[len(msgs)-1]
		last.Content = mergeContent(last.Content, content)
		return msgs
	}
	return append(msgs, anthropicMessage{Role: role, Content: content})
}

// appendToolResultBlock adds a tool_result block to the trailing user message,
// after its earlier results and before any other block, or starts a new one.
func appendToolResultBlock(block anthropicContentBlock, msgs []anthropicMessage) []anthropicMessage {
	if len(msgs) > 0 && msgs[len(msgs)-1].Role == "user" {
		last := &msgs[len(msgs)-1]
		blocks := toContentBlocks(last.Content)
		at := 0
		for at < len(blocks) && blocks[at].Type == "tool_result" {
			at++
		}
		last.Content = slices.Insert(blocks, at, block)
		return msgs
	}
	return append(msgs, anthropicMessage{
		Role:    "user",
		Content: []anthropicContentBlock{block},
	})
}

// mergeContent combines two content values (string or []anthropicContentBlock).
func mergeContent(existing, new any) any {
	existingBlocks := toContentBlocks(existing)
	newBlocks := toContentBlocks(new)
	return append(existingBlocks, newBlocks...)
}

func toContentBlocks(content any) []anthropicContentBlock {
	switch v := content.(type) {
	case string:
		if v == "" || v == " " {
			return nil
		}
		return []anthropicContentBlock{{Type: "text", Text: v}}
	case []anthropicContentBlock:
		return v
	default:
		return nil
	}
}

func translateUserContent(content any) (any, error) {
	if content == nil {
		return " ", nil // Anthropic requires non-empty content
	}

	switch v := content.(type) {
	case string:
		if v == "" {
			return " ", nil
		}
		return v, nil

	case []interface{}:
		var blocks []anthropicContentBlock
		for _, part := range v {
			m, ok := part.(map[string]interface{})
			if !ok {
				return nil, fmt.Errorf("Anthropic content parts must be objects")
			}
			partType, _ := m["type"].(string)
			switch partType {
			case "text":
				text, ok := m["text"].(string)
				if !ok {
					return nil, fmt.Errorf("text content must be a string")
				}
				if text != "" {
					blocks = append(blocks, anthropicContentBlock{Type: "text", Text: text})
				}
			case "image_url":
				imgBlock, err := translateImageURL(m)
				if err != nil {
					return nil, err
				}
				if imgBlock != nil {
					blocks = append(blocks, *imgBlock)
				}
			default:
				return nil, fmt.Errorf("unsupported content part: the Anthropic bridge accepts text and image_url only")
			}
		}
		if len(blocks) == 0 {
			return " ", nil
		}
		return blocks, nil
	}

	return nil, fmt.Errorf("unsupported Anthropic user content shape")
}

func translateImageURL(part map[string]interface{}) (*anthropicContentBlock, error) {
	imgURLIface, ok := part["image_url"]
	if !ok {
		return nil, fmt.Errorf("missing image_url in part")
	}
	imgURLMap, ok := imgURLIface.(map[string]interface{})
	if !ok {
		return nil, fmt.Errorf("image_url is not a map")
	}
	urlStr, _ := imgURLMap["url"].(string)
	if urlStr == "" {
		return nil, fmt.Errorf("image_url.url is empty")
	}

	// Handle data: URIs (base64 encoded images)
	if strings.HasPrefix(urlStr, "data:") {
		mediaType, data, err := parseDataURI(urlStr)
		if err != nil {
			return nil, fmt.Errorf("parse image data URI: %w", err)
		}
		return &anthropicContentBlock{
			Type: "image",
			Source: &anthropicImageSource{
				Type:      "base64",
				MediaType: mediaType,
				Data:      data,
			},
		}, nil
	}

	// External URLs: Anthropic supports URL sources since 2024-10-22.
	// The url-type source uses the "url" field, not "data".
	return &anthropicContentBlock{
		Type: "image",
		Source: &anthropicImageSource{
			Type: "url",
			URL:  urlStr,
		},
	}, nil
}

func parseDataURI(dataURI string) (mediaType, data string, err error) {
	// Format: data:image/png;base64,iVBOR...
	rest := strings.TrimPrefix(dataURI, "data:")
	parts := strings.SplitN(rest, ",", 2)
	if len(parts) != 2 {
		return "", "", fmt.Errorf("invalid data URI format")
	}
	meta := parts[0] // e.g. "image/png;base64"
	data = parts[1]

	// Validate base64 data
	if _, err := base64.StdEncoding.DecodeString(data); err != nil {
		// Try URL-safe encoding
		if _, err := base64.URLEncoding.DecodeString(data); err != nil {
			return "", "", fmt.Errorf("invalid base64 data: %w", err)
		}
	}

	// Extract MIME type
	mediaType = strings.Split(meta, ";")[0]
	if mediaType == "" {
		mediaType = "image/png"
	}
	return mediaType, data, nil
}

func guessMediaType(url string) string {
	lower := strings.ToLower(url)
	// Strip query string and fragment before inspecting the file extension.
	if idx := strings.IndexByte(lower, '?'); idx != -1 {
		lower = lower[:idx]
	}
	if idx := strings.IndexByte(lower, '#'); idx != -1 {
		lower = lower[:idx]
	}
	switch {
	case strings.HasSuffix(lower, ".png"):
		return "image/png"
	case strings.HasSuffix(lower, ".gif"):
		return "image/gif"
	case strings.HasSuffix(lower, ".webp"):
		return "image/webp"
	default:
		return "image/jpeg"
	}
}

// ---------------------------------------------------------------------------
// Response translation: Anthropic → OpenAI (non-streaming)
// ---------------------------------------------------------------------------

func translateAnthropicResponse(resp *http.Response) (*http.Response, error) {
	body, err := io.ReadAll(resp.Body)
	resp.Body.Close()
	if err != nil {
		return nil, fmt.Errorf("anthropic transport: read response: %w", err)
	}

	var antResp anthropicResponse
	if err := json.Unmarshal(body, &antResp); err != nil {
		return nil, fmt.Errorf("anthropic transport: unmarshal response: %w", err)
	}

	oaiResp := mapAnthropicToOpenAI(antResp)

	oaiBody, err := json.Marshal(oaiResp)
	if err != nil {
		return nil, fmt.Errorf("anthropic transport: marshal openai response: %w", err)
	}

	resp.Body = io.NopCloser(bytes.NewReader(oaiBody))
	resp.ContentLength = int64(len(oaiBody))
	resp.Header.Set("Content-Type", "application/json")
	return resp, nil
}

func mapAnthropicToOpenAI(ant anthropicResponse) openaiResponse {
	var content string
	var toolCalls []openaiToolCall
	var reasoningBlocks []json.RawMessage
	toolIdx := 0

	for _, block := range ant.Content {
		switch block.Type {
		case "text":
			if content != "" {
				content += "\n"
			}
			content += block.Text
		case "tool_use":
			args := string(block.Input)
			if args == "" {
				args = "{}"
			}
			idx := toolIdx
			toolCalls = append(toolCalls, openaiToolCall{
				ID:   block.ID,
				Type: "function",
				Function: openaiToolCallFn{
					Name:      block.Name,
					Arguments: args,
				},
				Index: &idx,
			})
			toolIdx++
		case "thinking", "redacted_thinking":
			reasoningBlocks = append(reasoningBlocks, nativeThinkingBlock(block))
		}
	}

	finishReason := mapStopReason(ant.StopReason)

	return openaiResponse{
		ID:      "chatcmpl-" + strings.TrimPrefix(ant.ID, "msg_"),
		Object:  "chat.completion",
		Created: 0, // Anthropic doesn't return a timestamp
		Model:   ant.Model,
		Choices: []openaiChoice{
			{
				Index: 0,
				Message: openaiRespMessage{
					Role:      "assistant",
					Content:   content,
					ToolCalls: toolCalls,
					Reasoning: encodeAnthropicReasoning(reasoningBlocks),
				},
				FinishReason: &finishReason,
			},
		},
		Usage: ant.Usage.openAI(),
	}
}

func mapStopReason(reason string) string {
	switch reason {
	case "end_turn":
		return "stop"
	case "tool_use":
		return "tool_calls"
	case "max_tokens", "model_context_window_exceeded":
		return "length"
	case "stop_sequence":
		return "stop"
	case "refusal":
		return "content_filter"
	case "stop", "tool_calls":
		// These are OpenAI successes, not native Anthropic completion reasons.
		return "anthropic_" + reason
	default:
		// Preserve unsupported, paused and missing reasons for the completion boundary.
		return reason
	}
}

// ---------------------------------------------------------------------------
// Error translation: Anthropic error → OpenAI-style error response
// ---------------------------------------------------------------------------

func translateAnthropicError(resp *http.Response) (*http.Response, error) {
	body, err := io.ReadAll(resp.Body)
	resp.Body.Close()
	if err != nil {
		return nil, fmt.Errorf("anthropic transport: read error response: %w", err)
	}

	// Try to parse Anthropic error format
	var antErr struct {
		Type  string `json:"type"`
		Error struct {
			Type    string `json:"type"`
			Message string `json:"message"`
		} `json:"error"`
	}

	errMsg := string(body)
	if json.Unmarshal(body, &antErr) == nil && antErr.Error.Message != "" {
		errMsg = antErr.Error.Message
	}

	// Map to OpenAI error format
	oaiErr := map[string]interface{}{
		"error": map[string]interface{}{
			"message": errMsg,
			"type":    antErr.Error.Type,
			"code":    strconv.Itoa(resp.StatusCode),
		},
	}

	oaiBody, _ := json.Marshal(oaiErr)
	resp.Body = io.NopCloser(bytes.NewReader(oaiBody))
	resp.ContentLength = int64(len(oaiBody))
	resp.Header.Set("Content-Type", "application/json")
	return resp, nil
}

// ---------------------------------------------------------------------------
// Streaming translation: Anthropic SSE → OpenAI SSE
// ---------------------------------------------------------------------------

func translateAnthropicStream(resp *http.Response, model string, thinkingCB func(content, state string)) (*http.Response, error) {
	pr, pw := io.Pipe()
	body := &anthropicStreamBody{PipeReader: pr, original: resp.Body}

	go func() {
		defer body.closeOriginal()
		_ = pw.CloseWithError(translateStreamEvents(body.original, pw, model, thinkingCB))
	}()

	resp.Body = body
	resp.ContentLength = -1
	resp.Header.Del("Content-Length")
	// Keep Content-Type as text/event-stream
	return resp, nil
}

type anthropicStreamBody struct {
	*io.PipeReader
	original io.ReadCloser
	once     sync.Once
	closeErr error
}

func (b *anthropicStreamBody) closeOriginal() error {
	b.once.Do(func() { b.closeErr = b.original.Close() })
	return b.closeErr
}

func (b *anthropicStreamBody) Close() error {
	return errors.Join(b.PipeReader.Close(), b.closeOriginal())
}

func translateStreamEvents(reader io.Reader, writer io.Writer, model string, thinkingCB func(content, state string)) error {
	scanner := bufio.NewScanner(reader)
	// Increase buffer for large streaming payloads
	scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)

	var currentEvent string
	var msgID string
	var msgModel string
	var finishReason string

	// Anthropic sends input_tokens in message_start and output_tokens in message_delta.
	// We need to cache the start usage so the final delta can report complete usage.
	var msgStartUsage *anthropicUsage

	// Track tool call indices: block index → tool_calls array index
	toolCallIndex := 0
	blockToolIndices := map[int]int{}

	// Track active thinking block state
	thinkingBlockActive := false
	defer func() {
		if thinkingBlockActive && thinkingCB != nil {
			thinkingCB("", "stop")
		}
	}()
	var thinkingBlocks []json.RawMessage
	thinkingIndices := map[int]int{}

	for scanner.Scan() {
		line := scanner.Text()

		if value, ok := strings.CutPrefix(line, "event:"); ok {
			currentEvent = strings.TrimSpace(value)
			continue
		}

		data, ok := strings.CutPrefix(line, "data:")
		if !ok {
			continue
		}

		data = strings.TrimSpace(data)
		if data == "" {
			continue
		}
		switch currentEvent {
		case "message_start", "content_block_start", "content_block_delta", "content_block_stop", "message_delta", "message_stop", "error":
			if !strings.HasPrefix(data, "{") {
				return fmt.Errorf("anthropic stream: expected an object for %s", currentEvent)
			}
		}
		if finishReason != "" && (currentEvent == "message_start" || currentEvent == "content_block_start" || currentEvent == "content_block_delta") {
			return fmt.Errorf("anthropic stream: content after stop reason")
		}

		switch currentEvent {
		case "message_start":
			var evt anthropicStreamMessageStart
			if err := json.Unmarshal([]byte(data), &evt); err != nil {
				return fmt.Errorf("anthropic stream: decode message_start: %w", err)
			}
			if evt.Message.ID == "" {
				return fmt.Errorf("anthropic stream: message_start has no message ID")
			}
			msgID = "chatcmpl-" + strings.TrimPrefix(evt.Message.ID, "msg_")
			msgModel = evt.Message.Model
			if msgModel == "" {
				msgModel = model
			}
			msgStartUsage = &evt.Message.Usage
			// Emit initial chunk with role
			chunk := openaiStreamChunk{
				ID:     msgID,
				Object: "chat.completion.chunk",
				Model:  msgModel,
				Choices: []openaiChoice{
					{Index: 0, Delta: &openaiRespDelta{Role: "assistant"}},
				},
			}
			initialUsage := msgStartUsage.openAI()
			chunk.Usage = &initialUsage
			if err := writeSSEChunk(writer, chunk); err != nil {
				return err
			}

		case "content_block_start":
			var evt anthropicStreamContentBlockStart
			if err := json.Unmarshal([]byte(data), &evt); err != nil {
				return fmt.Errorf("anthropic stream: decode content_block_start: %w", err)
			}
			if evt.Index < 0 || evt.ContentBlock.Type == "" {
				return fmt.Errorf("anthropic stream: invalid content_block_start")
			}
			if evt.ContentBlock.Type == "tool_use" {
				if _, duplicate := blockToolIndices[evt.Index]; duplicate || evt.ContentBlock.ID == "" || evt.ContentBlock.Name == "" {
					return fmt.Errorf("anthropic stream: invalid or duplicate tool block")
				}
				idx := toolCallIndex
				blockToolIndices[evt.Index] = idx
				chunk := openaiStreamChunk{
					ID:     msgID,
					Object: "chat.completion.chunk",
					Model:  msgModel,
					Choices: []openaiChoice{
						{Index: 0, Delta: &openaiRespDelta{
							ToolCalls: []openaiToolCall{
								{
									Index: &idx,
									ID:    evt.ContentBlock.ID,
									Type:  "function",
									Function: openaiToolCallFn{
										Name:      evt.ContentBlock.Name,
										Arguments: "",
									},
								},
							},
						}},
					},
				}
				if err := writeSSEChunk(writer, chunk); err != nil {
					return err
				}
				toolCallIndex++
			} else if evt.ContentBlock.Type == "thinking" || evt.ContentBlock.Type == "redacted_thinking" {
				thinkingIndices[evt.Index] = len(thinkingBlocks)
				thinkingBlocks = append(thinkingBlocks, nativeThinkingBlock(evt.ContentBlock))
				thinkingBlockActive = evt.ContentBlock.Type == "thinking"
				if thinkingCB != nil {
					thinkingCB("", "start")
				}
			}
			// text blocks: no initial chunk needed

		case "content_block_delta":
			var evt anthropicStreamContentBlockDelta
			if err := json.Unmarshal([]byte(data), &evt); err != nil {
				return fmt.Errorf("anthropic stream: decode content_block_delta: %w", err)
			}
			if evt.Index < 0 || evt.Delta.Type == "" {
				return fmt.Errorf("anthropic stream: invalid content_block_delta")
			}

			switch evt.Delta.Type {
			case "text_delta":
				chunk := openaiStreamChunk{
					ID:     msgID,
					Object: "chat.completion.chunk",
					Model:  msgModel,
					Choices: []openaiChoice{
						{Index: 0, Delta: &openaiRespDelta{Content: evt.Delta.Text}},
					},
				}
				if err := writeSSEChunk(writer, chunk); err != nil {
					return err
				}

			case "input_json_delta":
				idx, known := blockToolIndices[evt.Index]
				if !known {
					return fmt.Errorf("anthropic stream: tool delta has no matching tool block")
				}
				chunk := openaiStreamChunk{
					ID:     msgID,
					Object: "chat.completion.chunk",
					Model:  msgModel,
					Choices: []openaiChoice{
						{Index: 0, Delta: &openaiRespDelta{
							ToolCalls: []openaiToolCall{
								{
									Index: &idx,
									Function: openaiToolCallFn{
										Arguments: evt.Delta.PartialJSON,
									},
								},
							},
						}},
					},
				}
				if err := writeSSEChunk(writer, chunk); err != nil {
					return err
				}

			case "signature_delta":
				if i, ok := thinkingIndices[evt.Index]; ok {
					thinkingBlocks[i] = appendThinkingField(thinkingBlocks[i], "signature", evt.Delta.Signature)
				}
			case "thinking_delta":
				if i, ok := thinkingIndices[evt.Index]; ok {
					thinkingBlocks[i] = appendThinkingField(thinkingBlocks[i], "thinking", evt.Delta.Thinking)
				}
				if thinkingBlockActive && thinkingCB != nil {
					thinkingCB(evt.Delta.Thinking, "delta")
				}
			}

		case "content_block_stop":
			if !json.Valid([]byte(data)) {
				return fmt.Errorf("anthropic stream: invalid content_block_stop")
			}
			if thinkingBlockActive {
				thinkingBlockActive = false
				if thinkingCB != nil {
					thinkingCB("", "stop")
				}
			}

		case "message_delta":
			var evt anthropicStreamMessageDelta
			if err := json.Unmarshal([]byte(data), &evt); err != nil {
				return fmt.Errorf("anthropic stream: decode message_delta: %w", err)
			}
			if evt.Delta.StopReason != "" && finishReason != "" && mapStopReason(evt.Delta.StopReason) != finishReason {
				return fmt.Errorf("anthropic stream: conflicting stop reasons")
			}
			if evt.Delta.StopReason != "" && len(thinkingBlocks) > 0 {
				if err := writeSSEChunk(writer, openaiStreamChunk{ID: msgID, Object: "chat.completion.chunk", Model: msgModel,
					Choices: []openaiChoice{{Index: 0, Delta: &openaiRespDelta{Reasoning: encodeAnthropicReasoning(thinkingBlocks)}}}}); err != nil {
					return err
				}
				thinkingBlocks = nil
			}
			chunk := openaiStreamChunk{
				ID:      msgID,
				Object:  "chat.completion.chunk",
				Model:   msgModel,
				Choices: []openaiChoice{},
			}
			if evt.Delta.StopReason != "" {
				// The native terminal event must arrive before success reaches the SDK.
				finishReason = mapStopReason(evt.Delta.StopReason)
			}
			if evt.Usage != nil {
				combined := *evt.Usage
				if msgStartUsage != nil {
					if combined.InputTokens == 0 {
						combined.InputTokens = msgStartUsage.InputTokens
						combined.inputPresent = combined.inputPresent || msgStartUsage.inputPresent
					}
					if combined.CacheReadTokens == nil {
						combined.CacheReadTokens = msgStartUsage.CacheReadTokens
					}
					if combined.CacheWriteTokens == nil {
						combined.CacheWriteTokens = msgStartUsage.CacheWriteTokens
					}
				}
				usage := combined.openAI()
				chunk.Usage = &usage
			}
			if err := writeSSEChunk(writer, chunk); err != nil {
				return err
			}

		case "message_stop":
			if !json.Valid([]byte(data)) || finishReason == "" {
				return io.ErrUnexpectedEOF
			}
			if err := writeSSEChunk(writer, openaiStreamChunk{ID: msgID, Object: "chat.completion.chunk", Model: msgModel,
				Choices: []openaiChoice{{Index: 0, FinishReason: &finishReason}}}); err != nil {
				return err
			}
			_, err := io.WriteString(writer, "data: [DONE]\n\n")
			return err

		case "error":
			var evt anthropicStreamError
			if err := json.Unmarshal([]byte(data), &evt); err != nil {
				return fmt.Errorf("anthropic stream: decode error event: %w", err)
			}
			if evt.Error.Type == "" || evt.Error.Message == "" {
				return fmt.Errorf("anthropic stream: incomplete error event")
			}
			return &openai.APIError{HTTPStatusCode: anthropicStreamErrorStatus(evt.Error.Type), Type: evt.Error.Type, Message: evt.Error.Message}

		case "ping":
			// Ignore Anthropic ping events
		}

		currentEvent = ""
	}

	if err := scanner.Err(); err != nil {
		return err
	}
	return io.ErrUnexpectedEOF
}

func anthropicStreamErrorStatus(kind string) int {
	switch kind {
	case "invalid_request_error":
		return http.StatusBadRequest
	case "authentication_error":
		return http.StatusUnauthorized
	case "permission_error":
		return http.StatusForbidden
	case "not_found_error":
		return http.StatusNotFound
	case "request_too_large":
		return http.StatusRequestEntityTooLarge
	case "rate_limit_error":
		return http.StatusTooManyRequests
	case "overloaded_error":
		return 529
	default:
		return http.StatusInternalServerError
	}
}

func writeSSEChunk(w io.Writer, chunk openaiStreamChunk) error {
	data, err := json.Marshal(chunk)
	if err != nil {
		return err
	}
	_, err = fmt.Fprintf(w, "data: %s\n\n", data)
	return err
}
