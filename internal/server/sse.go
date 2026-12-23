package server

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode"

	"aurago/internal/security"
)

// SSEEventType is a strongly-typed SSE event identifier for typed broadcast messages.
// Typed events use the format {"type":"<event>","payload":{...}} and are distinct
// from the legacy {"event":"...","detail":"..."} format used by Send/SendJSON.
type SSEEventType string

const (
	EventSystemMetrics     SSEEventType = "system_metrics"
	EventMemoryUpdate      SSEEventType = "memory_update"
	EventBudgetUpdate      SSEEventType = "budget_update"
	EventAgentStatus       SSEEventType = "agent_status"
	EventMissionUpdate     SSEEventType = "mission_update"
	EventAuditUpdate       SSEEventType = "audit_update"
	EventContainerUpdate   SSEEventType = "container_update"
	EventPersonalityUpdate SSEEventType = "personality_update"
	EventTsnetStatus       SSEEventType = "tsnet_status"
	EventLogLine           SSEEventType = "log_line"
	EventToast             SSEEventType = "toast"
	EventSystemWarning     SSEEventType = "system_warning"
	EventDaemonUpdate      SSEEventType = "daemon_update"
	EventLLMStreamDelta    SSEEventType = "llm_stream_delta"
	EventLLMStreamDone     SSEEventType = "llm_stream_done"
	EventTokenUpdate       SSEEventType = "token_update"
	EventToolCallPreview   SSEEventType = "tool_call_preview"
	EventAgentAction       SSEEventType = "agent_action"
	EventAgentError        SSEEventType = "agent_error"
	EventThinkingBlock     SSEEventType = "thinking_block"
	EventCoAgentProgress   SSEEventType = "coagent_progress"
	EventSpaceAgentMessage SSEEventType = "space_agent_message"
	EventVirtualDesktop    SSEEventType = "virtual_desktop_event"
	EventQuestionUser      SSEEventType = "question_user"
)

// SSEBroadcaster manages Server-Sent Events connections and broadcasts messages.
type SSEBroadcaster struct {
	mu            sync.RWMutex
	clients       map[chan string]string
	worldObserver func(SSEEventType, any)
}

// NewSSEBroadcaster creates a new broadcaster instance.
func NewSSEBroadcaster() *SSEBroadcaster {
	return &SSEBroadcaster{
		clients: make(map[chan string]string),
	}
}

// Send broadcasts a JSON event string to all connected SSE clients (non-blocking).
func (b *SSEBroadcaster) Send(event, detail string) {
	detail = security.Scrub(detail)
	payload, _ := json.Marshal(struct {
		Event  string `json:"event"`
		Detail string `json:"detail"`
	}{event, detail})
	b.broadcast(string(payload))
}

// SendJSON broadcasts a raw JSON string to all connected SSE clients (non-blocking).
func (b *SSEBroadcaster) SendJSON(jsonMsg string) {
	// Registered secrets are redacted inside every decoded JSON value.
	b.broadcast(scrubSSEJSON(jsonMsg))
}

func (b *SSEBroadcaster) broadcast(msg string) int {
	b.mu.RLock()
	staleClients := make([]chan string, 0)
	delivered := 0
	for ch := range b.clients {
		select {
		case ch <- msg:
			delivered++
		default:
			// Channel full: mark client as stale so it gets unsubscribed.
			// The client will reconnect automatically via SSE reconnect.
			staleClients = append(staleClients, ch)
		}
	}
	b.mu.RUnlock()

	for _, ch := range staleClients {
		b.unsubscribe(ch)
	}
	return delivered
}

func (b *SSEBroadcaster) broadcastToSession(sessionID, msg string) int {
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" {
		return 0
	}
	b.mu.RLock()
	staleClients := make([]chan string, 0)
	delivered := 0
	for ch, clientSessionID := range b.clients {
		if clientSessionID != sessionID {
			continue
		}
		select {
		case ch <- msg:
			delivered++
		default:
			staleClients = append(staleClients, ch)
		}
	}
	b.mu.RUnlock()

	for _, ch := range staleClients {
		b.unsubscribe(ch)
	}
	return delivered
}

// BroadcastType sends a typed SSE event with a structured payload to all clients.
// Messages are formatted as {"type":"<eventType>","payload":<payload>}.
func (b *SSEBroadcaster) BroadcastType(eventType SSEEventType, payload any) {
	b.mu.RLock()
	observer := b.worldObserver
	b.mu.RUnlock()
	if observer != nil {
		observer(eventType, payload)
	}
	msg, err := json.Marshal(struct {
		Type    SSEEventType `json:"type"`
		Payload any          `json:"payload"`
	}{eventType, payload})
	if err != nil {
		return
	}
	b.SendJSON(string(msg))
}

// BroadcastToSession sends a typed event only to clients subscribed to the
// exact session. It reports whether at least one matching client accepted it.
func (b *SSEBroadcaster) BroadcastToSession(sessionID string, eventType SSEEventType, payload any) bool {
	b.mu.RLock()
	observer := b.worldObserver
	b.mu.RUnlock()
	if observer != nil {
		observer(eventType, payload)
	}
	msg, err := json.Marshal(struct {
		Type    SSEEventType `json:"type"`
		Payload any          `json:"payload"`
	}{eventType, payload})
	if err != nil {
		return false
	}
	return b.broadcastToSession(sessionID, scrubSSEJSON(string(msg))) > 0
}

// scrubSSEJSON redacts registered secrets inside every JSON string (and number)
// of an already serialized SSE message. Scrubbing decoded values matches what
// the browser sees after JSON.parse, so escapes such as \u0026 cannot hide a
// secret and redaction can never break the JSON structure. The original bytes
// are returned unchanged when nothing was redacted; non-JSON input falls back
// to plain text scrubbing.
func scrubSSEJSON(msg string) string {
	if msg == "" {
		return ""
	}
	dec := json.NewDecoder(strings.NewReader(msg))
	dec.UseNumber()
	var doc any
	if err := dec.Decode(&doc); err != nil {
		return security.Scrub(msg)
	}
	if _, err := dec.Token(); err != io.EOF {
		return security.Scrub(msg)
	}
	scrubbed, changed := scrubJSONStrings(doc)
	if !changed {
		return msg
	}
	out, err := json.Marshal(scrubbed)
	if err != nil {
		return security.Scrub(msg)
	}
	return string(out)
}

// scrubJSONStrings applies security.Scrub to every string, map key and number
// of a decoded JSON value and reports whether anything changed. A redacted
// number becomes the string placeholder.
func scrubJSONStrings(v any) (any, bool) {
	switch t := v.(type) {
	case string:
		s := security.Scrub(t)
		return s, s != t
	case json.Number:
		s := security.Scrub(t.String())
		if s != t.String() {
			return s, true
		}
		return t, false
	case map[string]any:
		changed := false
		out := make(map[string]any, len(t))
		for key, value := range t {
			newKey := security.Scrub(key)
			newValue, valueChanged := scrubJSONStrings(value)
			if newKey != key || valueChanged {
				changed = true
			}
			out[newKey] = newValue
		}
		return out, changed
	case []any:
		changed := false
		for i, value := range t {
			newValue, valueChanged := scrubJSONStrings(value)
			if valueChanged {
				t[i] = newValue
				changed = true
			}
		}
		return t, changed
	default:
		return v, false
	}
}

type LLMStreamDeltaPayload struct {
	SessionID    string `json:"session_id,omitempty"`
	Content      string `json:"content,omitempty"`
	Reasoning    string `json:"reasoning,omitempty"`
	ToolName     string `json:"tool_name,omitempty"`
	ToolID       string `json:"tool_id,omitempty"`
	Index        int    `json:"index,omitempty"`
	FinishReason string `json:"finish_reason,omitempty"`
}

type LLMStreamDonePayload struct {
	SessionID    string `json:"session_id,omitempty"`
	FinishReason string `json:"finish_reason,omitempty"`
	Error        string `json:"error,omitempty"`
	Code         string `json:"code,omitempty"` // of the error, see desktopTurnErrorCode
}

type AgentErrorPayload struct {
	SessionID string `json:"session_id,omitempty"`
	Code      string `json:"code"`
	Message   string `json:"message"`
	Status    int    `json:"status"`
}

type ThinkingBlockPayload struct {
	SessionID string `json:"session_id,omitempty"`
	Provider  string `json:"provider,omitempty"`
	Content   string `json:"content,omitempty"`
	State     string `json:"state,omitempty"`
}

type TokenUpdatePayload struct {
	SessionID        string `json:"session_id,omitempty"`
	PromptTokens     int    `json:"prompt"`
	CompletionTokens int    `json:"completion"`
	TotalTokens      int    `json:"total"`
	SessionTotal     int    `json:"session_total"`
	GlobalTotal      int    `json:"global_total"`
	IsEstimated      bool   `json:"is_estimated"`
	IsFinal          bool   `json:"is_final"`
	Source           string `json:"source,omitempty"`
}

type ToolCallPreviewPayload struct {
	Action  string `json:"action"`
	RawJSON string `json:"raw_json,omitempty"`
}

// ClientCount returns the number of currently connected SSE clients.
func (b *SSEBroadcaster) ClientCount() int {
	b.mu.RLock()
	defer b.mu.RUnlock()
	return len(b.clients)
}

// subscribe registers a new client channel. A missing session keeps the
// connection eligible for global events only.
func (b *SSEBroadcaster) subscribe(sessionIDs ...string) chan string {
	sessionID := ""
	if len(sessionIDs) > 0 {
		sessionID = strings.TrimSpace(sessionIDs[0])
	}
	ch := make(chan string, 128)
	b.mu.Lock()
	b.clients[ch] = sessionID
	b.mu.Unlock()
	return ch
}

// unsubscribe removes a client channel and closes it.
func (b *SSEBroadcaster) unsubscribe(ch chan string) {
	b.mu.Lock()
	if _, ok := b.clients[ch]; !ok {
		b.mu.Unlock()
		return
	}
	delete(b.clients, ch)
	b.mu.Unlock()
	close(ch)
}

func writeSSEComment(w http.ResponseWriter, flusher http.Flusher, comment string) error {
	if _, err := io.WriteString(w, ": "+comment+"\n\n"); err != nil {
		return err
	}
	flusher.Flush()
	return nil
}

func writeSSEData(w http.ResponseWriter, flusher http.Flusher, data string) error {
	if _, err := io.WriteString(w, "data: "+data+"\n\n"); err != nil {
		return err
	}
	flusher.Flush()
	return nil
}

// ServeHTTP implements the /events SSE endpoint handler.
func (b *SSEBroadcaster) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate, private")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	flusher, ok := w.(http.Flusher)
	if !ok {
		jsonError(w, "Streaming unsupported", http.StatusInternalServerError)
		return
	}

	sessionID := strings.TrimSpace(r.URL.Query().Get("session_id"))
	if len(sessionID) > 120 || strings.IndexFunc(sessionID, unicode.IsControl) >= 0 {
		jsonError(w, "Invalid session_id", http.StatusBadRequest)
		return
	}
	ch := b.subscribe(sessionID)
	defer b.unsubscribe(ch)

	// Flush headers immediately so the browser's EventSource fires onopen
	// without waiting for the first real message.
	if err := writeSSEComment(w, flusher, "ping"); err != nil {
		return
	}

	ctx := r.Context()
	heartbeat := time.NewTicker(20 * time.Second)
	defer heartbeat.Stop()
	for {
		select {
		case msg, ok := <-ch:
			if !ok {
				return
			}
			if err := writeSSEData(w, flusher, msg); err != nil {
				return
			}
		case <-heartbeat.C:
			if err := writeSSEComment(w, flusher, "ping"); err != nil {
				return
			}
		case <-ctx.Done():
			return
		}
	}
}
