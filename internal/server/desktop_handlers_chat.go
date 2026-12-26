package server

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"aurago/internal/agent"
	"aurago/internal/commands"
	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/memory"
	"aurago/internal/security"
	"aurago/internal/tools"

	"github.com/sashabaranov/go-openai"
)

const (
	desktopChatSessionID               = "virtual-desktop"
	desktopChatMessageSource           = "virtual_desktop_chat"
	homepageStudioMessageSource        = "homepage_studio"
	desktopChatAgentTurnTimeout        = 30 * time.Minute
	desktopChatStreamHeartbeatInterval = 15 * time.Second
)

type formaDesktopOwnerKey struct{}

func handleDesktopChat(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		requestCtx := r.Context()
		if !authenticateDesktopPermission(s, w, r, desktopScopeAdmin) {
			return
		}
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var body struct {
			Message string             `json:"message"`
			Context desktopChatContext `json:"context"`
		}
		if err := decodeDesktopJSON(w, r, &body, desktopChatJSONBodyLimit); err != nil {
			jsonError(w, "Invalid JSON", http.StatusBadRequest)
			return
		}
		body.Message = strings.TrimSpace(body.Message)
		if body.Message == "" {
			jsonError(w, "Message is required", http.StatusBadRequest)
			return
		}
		if s == nil || s.Cfg == nil {
			jsonError(w, "server not configured", http.StatusInternalServerError)
			return
		}
		if err := checkDesktopChat(&body.Context, body.Message); err != nil {
			writeCodeStudioOpError(w, err)
			return
		}
		sessionID := desktopChatSessionFor(body.Context)
		operation := desktopExecute
		if commands.IsStop(body.Message) {
			operation = desktopStop
		}
		if isCodeStudioChatContext(body.Context) {
			r = r.WithContext(withCodeStudioWork(r.Context()))
		}
		if !checkDesktopOperation(s, w, r, operation) {
			return
		}
		if !commands.IsStop(body.Message) {
			turnCtx, unlockSession, turnErr := s.lockChatSessionTurn(r.Context(), sessionID)
			if turnErr == nil {
				defer unlockSession()
				r = r.WithContext(turnCtx)
				turnErr = turnCtx.Err()
			}
			if turnErr != nil {
				var coded *codeStudioRemoteError
				if turnErr = desktopTurnStartError(body.Context, turnErr); errors.As(turnErr, &coded) {
					writeCodeStudioRemoteError(w, coded)
				} else if requestCtx.Err() == nil {
					s.answerDesktopChatFailure(w, turnErr, nil)
				}
				return
			}
		}
		if answer, handled, err := handleDesktopSlashCommand(s, sessionID, body.Message); handled {
			if err != nil {
				if s.Logger != nil {
					s.Logger.Error("Desktop command execution failed", "error", err)
				}
				s.answerDesktopChatFailure(w, err, nil)
				return
			}
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok", "answer": answer})
			return
		}
		turnCtx, studioTurn, err := s.beginCodeStudioTurn(r.Context(), body.Context, body.Message)
		if err != nil {
			writeCodeStudioOpError(w, err)
			return
		}
		r = r.WithContext(turnCtx)
		ctx := context.WithValue(r.Context(), formaDesktopOwnerKey{}, s.formaChatOwner(r, desktopScopeAdmin))
		answer, err := runDesktopAgentChat(ctx, s, body.Message, body.Context)
		checkpoint := studioTurn.ended()
		if err != nil {
			if requestCtx.Err() == nil {
				s.answerDesktopChatFailure(w, err, checkpoint)
			}
			return
		}
		response := map[string]interface{}{"status": "ok", "answer": answer}
		if checkpoint != nil {
			response["checkpoint"] = checkpoint
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(response)
	}
}

func handleDesktopChatStream(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		requestCtx := r.Context()
		if !authenticateDesktopPermission(s, w, r, desktopScopeAdmin) {
			return
		}
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var body struct {
			Message string             `json:"message"`
			Context desktopChatContext `json:"context"`
		}
		if err := decodeDesktopJSON(w, r, &body, desktopChatJSONBodyLimit); err != nil {
			jsonError(w, "Invalid JSON", http.StatusBadRequest)
			return
		}
		body.Message = strings.TrimSpace(body.Message)
		if body.Message == "" {
			jsonError(w, "Message is required", http.StatusBadRequest)
			return
		}
		sessionID := desktopChatSessionFor(body.Context)
		operation := desktopExecute
		if commands.IsStop(body.Message) {
			operation = desktopStop
		}
		if isCodeStudioChatContext(body.Context) {
			r = r.WithContext(withCodeStudioWork(r.Context()))
		}
		if !checkDesktopOperation(s, w, r, operation) {
			return
		}

		flusher, canFlush := w.(http.Flusher)
		if !canFlush {
			jsonError(w, "streaming not supported", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")
		w.Header().Set("X-Accel-Buffering", "no")

		if s == nil || s.Cfg == nil {
			writeDesktopChatFailure(w, sessionID, desktopTurnFailed, "server not configured")
			flusher.Flush()
			return
		}
		if err := checkDesktopChat(&body.Context, body.Message); err != nil {
			writeDesktopChatRefusal(w, sessionID, err)
			flusher.Flush()
			return
		}

		if !commands.IsStop(body.Message) {
			turnCtx, unlockSession, turnErr := s.lockChatSessionTurn(r.Context(), sessionID)
			if turnErr != nil {
				var coded *codeStudioRemoteError
				if turnErr = desktopTurnStartError(body.Context, turnErr); errors.As(turnErr, &coded) {
					writeDesktopChatRefusal(w, sessionID, coded)
					flusher.Flush()
				} else if requestCtx.Err() == nil {
					s.failDesktopChat(w, sessionID, turnErr)
					flusher.Flush()
				}
				return
			}
			defer unlockSession()
			r = r.WithContext(turnCtx)
		}
		if err := r.Context().Err(); err != nil {
			if requestCtx.Err() == nil {
				s.failDesktopChat(w, sessionID, err)
				flusher.Flush()
			}
			return
		}
		if answer, handled, err := handleDesktopSlashCommand(s, sessionID, body.Message); handled {
			if err != nil {
				s.failDesktopChat(w, sessionID, err)
				flusher.Flush()
				return
			} else {
				sseWriteData(w, "final_response", answer)
			}
			sseWriteData(w, "done", "done")
			sseWriteDone(w)
			if canFlush {
				flusher.Flush()
			}
			return
		}
		turnCtx, studioTurn, err := s.beginCodeStudioTurn(r.Context(), body.Context, body.Message)
		if err != nil {
			writeDesktopChatRefusal(w, sessionID, err)
			flusher.Flush()
			return
		}
		r = r.WithContext(turnCtx)
		ownerCtx := context.WithValue(r.Context(), formaDesktopOwnerKey{}, s.formaChatOwner(r, desktopScopeAdmin))
		turn, err := prepareDesktopAgentTurn(ownerCtx, s, body.Message, body.Context, true)
		if err != nil {
			studioTurn.finish(r.Context())
			s.failDesktopChat(w, sessionID, err)
			if canFlush {
				flusher.Flush()
			}
			return
		}
		studioTurn.watch(&turn.runCfg)
		broker := &desktopStreamBroker{
			w:        w,
			flusher:  flusher,
			canFlush: canFlush,
		}
		llmCtx, llmCancel := context.WithTimeout(r.Context(), desktopChatAgentTurnTimeout)
		defer llmCancel()
		done := make(chan struct{})
		go func() {
			defer close(done)
			sseBroker := NewSSEBrokerAdapterWithSession(s.SSE, sessionID)
			combinedBroker := &desktopStreamCombinedBroker{
				ctx:          llmCtx,
				stream:       broker,
				sse:          sseBroker,
				shortTermMem: s.ShortTermMem,
				sessionID:    sessionID,
				studioTurn:   studioTurn,
			}
			_, err := agent.ExecuteAgentLoop(llmCtx, turn.req, turn.runCfg, true, combinedBroker)
			combinedBroker.sendCheckpoint()
			if err != nil {
				if requestCtx.Err() != nil {
					return
				}
				message, code := chatCompletionErrorMessage(desktopUILanguage(s), err), desktopTurnErrorCode(err)
				sseBroker.Send("error_recovery", message)
				sseBroker.SendTyped("llm_stream_done", LLMStreamDonePayload{SessionID: sessionID, FinishReason: "error", Error: message, Code: code})
				broker.mu.Lock()
				if !broker.closed {
					writeDesktopChatFailure(broker.w, sessionID, code, message)
					broker.closed = true
					broker.flusher.Flush()
				}
				broker.mu.Unlock()
			}
		}()
		heartbeat := time.NewTicker(desktopChatStreamHeartbeatInterval)
		defer heartbeat.Stop()
		streamFinished := false
		for !streamFinished {
			select {
			case <-done:
				streamFinished = true
			case <-r.Context().Done():
				llmCancel()
				<-done
				streamFinished = true
			case <-heartbeat.C:
				if !broker.sendHeartbeat() {
					llmCancel()
					<-done
					streamFinished = true
				}
			}
		}
		broker.mu.Lock()
		alreadyClosed := broker.closed
		broker.closed = true
		broker.mu.Unlock()
		if !alreadyClosed {
			sseWriteDone(w)
			if canFlush {
				flusher.Flush()
			}
		}
	}
}

type desktopStreamBroker struct {
	w        http.ResponseWriter
	flusher  http.Flusher
	canFlush bool
	mu       sync.Mutex
	closed   bool
}

func (b *desktopStreamBroker) sendHeartbeat() bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.closed {
		return false
	}
	if err := writeSSEComment(b.w, b.flusher, "heartbeat"); err != nil {
		b.closed = true
		return false
	}
	return true
}

type desktopStreamCombinedBroker struct {
	ctx            context.Context
	stream         *desktopStreamBroker
	sse            *SSEBrokerAdapter
	shortTermMem   *memory.SQLiteMemory
	sessionID      string
	hasTurnContent bool
	studioTurn     *codeStudioTurn // nil unless the turn has a checkpoint to report
	checkpointSent sync.Once
}

// sendCheckpoint seals the checkpoint of the turn and tells the page about it, once. It
// does so after an abort as well.
func (b *desktopStreamCombinedBroker) sendCheckpoint() {
	if b.studioTurn == nil {
		return
	}
	b.checkpointSent.Do(func() {
		checkpoint := b.studioTurn.finish(context.WithoutCancel(b.ctx))
		if checkpoint == nil {
			return
		}
		payload := enrichPayloadWithSessionID(checkpoint, b.sessionID)
		b.sse.SendTyped(codeStudioCheckpointEvent, payload)
		message, err := encodeTypedSSEEvent(codeStudioCheckpointEvent, payload)
		b.stream.mu.Lock()
		defer b.stream.mu.Unlock()
		if err != nil || b.stream.closed {
			return
		}
		fmt.Fprintf(b.stream.w, "data: %s\n\n", message)
		if b.stream.canFlush {
			b.stream.flusher.Flush()
		}
	})
}

func (b *desktopStreamCombinedBroker) Send(event, message string) {
	if b.ctx != nil && b.ctx.Err() != nil {
		return
	}
	if event == "done" { // all tools have ended; this closes the stream
		b.sendCheckpoint()
	}
	b.sse.Send(event, message)
	b.stream.mu.Lock()
	if b.stream.closed {
		b.stream.mu.Unlock()
		return
	}
	if event == "done" {
		if b.hasTurnContent {
			if answer := latestDesktopAssistantMessage(b.shortTermMem, b.sessionID); answer != "" {
				sseWriteData(b.stream.w, "final_response", answer)
			}
		}
		sseWriteDone(b.stream.w)
		b.stream.closed = true
		if b.stream.canFlush {
			b.stream.flusher.Flush()
		}
		b.stream.mu.Unlock()
		return
	}
	sseWriteData(b.stream.w, event, message)
	if b.stream.canFlush {
		b.stream.flusher.Flush()
	}
	b.stream.mu.Unlock()
}

func (b *desktopStreamCombinedBroker) SendJSON(jsonStr string) {
	if b.ctx != nil && b.ctx.Err() != nil {
		return
	}
	b.sse.SendJSON(jsonStr)
	b.stream.mu.Lock()
	if b.stream.closed {
		b.stream.mu.Unlock()
		return
	}
	fmt.Fprintf(b.stream.w, "data: %s\n\n", jsonStr)
	if b.stream.canFlush {
		b.stream.flusher.Flush()
	}
	b.stream.mu.Unlock()
}

func (b *desktopStreamCombinedBroker) SendTyped(eventType string, payload interface{}) bool {
	delivered, _ := b.SendTypedWithTransport(eventType, payload)
	return delivered
}

func (b *desktopStreamCombinedBroker) SendTypedWithTransport(eventType string, payload interface{}) (bool, string) {
	if b == nil || strings.TrimSpace(eventType) == "" {
		return false, "pending"
	}
	if b.ctx != nil && b.ctx.Err() != nil {
		return false, "pending"
	}
	sessionID := strings.TrimSpace(b.sessionID)
	if sessionID == "" && b.sse != nil {
		sessionID = strings.TrimSpace(b.sse.sessionID)
	}
	enriched := enrichPayloadWithSessionID(payload, sessionID)
	msg, err := encodeTypedSSEEvent(eventType, enriched)
	if err != nil {
		return false, "pending"
	}
	sseDelivered := b.sse != nil && b.sse.SendTyped(eventType, enriched)
	if b.stream == nil {
		return sseDelivered, "typed_session"
	}
	b.stream.mu.Lock()
	if b.stream.closed {
		b.stream.mu.Unlock()
		return sseDelivered, "typed_session"
	}
	_, writeErr := fmt.Fprintf(b.stream.w, "data: %s\n\n", security.Scrub(msg))
	if writeErr != nil {
		b.stream.closed = true
		b.stream.mu.Unlock()
		return sseDelivered, "typed_session"
	}
	if b.stream.canFlush {
		b.stream.flusher.Flush()
	}
	b.stream.mu.Unlock()
	return true, "direct_stream"
}

func (b *desktopStreamCombinedBroker) SendLLMStreamDelta(content, toolName, toolID string, index int, finishReason string) {
	if b.ctx != nil && b.ctx.Err() != nil {
		return
	}
	b.sse.SendLLMStreamDelta(content, toolName, toolID, index, finishReason)
	b.stream.mu.Lock()
	if b.stream.closed {
		b.stream.mu.Unlock()
		return
	}
	if strings.TrimSpace(content) != "" {
		b.hasTurnContent = true
	}
	payload := LLMStreamDeltaPayload{
		SessionID:    b.sse.sessionID,
		Content:      content,
		ToolName:     toolName,
		ToolID:       toolID,
		Index:        index,
		FinishReason: finishReason,
	}
	data, _ := json.Marshal(payload)
	sseWriteJSON(b.stream.w, "llm_stream_delta", data)
	if b.stream.canFlush {
		b.stream.flusher.Flush()
	}
	b.stream.mu.Unlock()
}

func (b *desktopStreamCombinedBroker) SendLLMStreamDone(finishReason string) {
	if b.ctx != nil && b.ctx.Err() != nil {
		return
	}
	b.sse.SendLLMStreamDone(finishReason)
	b.stream.mu.Lock()
	if b.stream.closed {
		b.stream.mu.Unlock()
		return
	}
	payload := LLMStreamDonePayload{
		SessionID:    b.sse.sessionID,
		FinishReason: finishReason,
	}
	data, _ := json.Marshal(payload)
	sseWriteJSON(b.stream.w, "llm_stream_done", data)
	if b.stream.canFlush {
		b.stream.flusher.Flush()
	}
	b.stream.mu.Unlock()
}

func (b *desktopStreamCombinedBroker) SendTokenUpdate(prompt, completion, total, sessionTotal, globalTotal int, isEstimated, isFinal bool, source string) {
	if b.ctx != nil && b.ctx.Err() != nil {
		return
	}
	b.sse.SendTokenUpdate(prompt, completion, total, sessionTotal, globalTotal, isEstimated, isFinal, source)
	b.stream.mu.Lock()
	if b.stream.closed {
		b.stream.mu.Unlock()
		return
	}
	payload := TokenUpdatePayload{
		SessionID:        b.sse.sessionID,
		PromptTokens:     prompt,
		CompletionTokens: completion,
		TotalTokens:      total,
		SessionTotal:     sessionTotal,
		GlobalTotal:      globalTotal,
		IsEstimated:      isEstimated,
		IsFinal:          isFinal,
		Source:           source,
	}
	data, _ := json.Marshal(payload)
	sseWriteJSON(b.stream.w, "token_update", data)
	if b.stream.canFlush {
		b.stream.flusher.Flush()
	}
	b.stream.mu.Unlock()
}

func (b *desktopStreamCombinedBroker) SendThinkingBlock(provider, content, state string) {
	if b.ctx != nil && b.ctx.Err() != nil {
		return
	}
	b.sse.SendThinkingBlock(provider, content, state)
	b.stream.mu.Lock()
	if b.stream.closed {
		b.stream.mu.Unlock()
		return
	}
	payload := ThinkingBlockPayload{
		SessionID: b.sse.sessionID,
		Provider:  provider,
		Content:   content,
		State:     state,
	}
	data, _ := json.Marshal(payload)
	sseWriteJSON(b.stream.w, "thinking_block", data)
	if b.stream.canFlush {
		b.stream.flusher.Flush()
	}
	b.stream.mu.Unlock()
}

func (b *desktopStreamCombinedBroker) Scrub(s string) string {
	return security.Scrub(s)
}

func latestDesktopAssistantMessage(shortTermMem *memory.SQLiteMemory, sessionID string) string {
	if shortTermMem == nil {
		return ""
	}
	if strings.TrimSpace(sessionID) == "" {
		sessionID = "virtual-desktop"
	}
	messages, err := shortTermMem.GetSessionMessages(sessionID)
	if err != nil {
		return ""
	}
	for i := len(messages) - 1; i >= 0; i-- {
		msg := messages[i]
		role := strings.ToLower(strings.TrimSpace(msg.Role))
		if role != "assistant" && role != "agent" {
			continue
		}
		content := strings.TrimSpace(msg.Content)
		if content == "" {
			continue
		}
		return security.StripThinkingTags(security.Scrub(content))
	}
	return ""
}

func sseWriteData(w http.ResponseWriter, event, data string) {
	encoded, _ := json.Marshal(map[string]string{"event": event, "detail": data})
	fmt.Fprintf(w, "data: %s\n\n", encoded)
}

func sseWriteJSON(w http.ResponseWriter, event string, jsonPayload []byte) {
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(jsonPayload, &raw); err == nil {
		evt, _ := json.Marshal(event)
		raw["event"] = evt
		if enriched, err := json.Marshal(raw); err == nil {
			fmt.Fprintf(w, "data: %s\n\n", enriched)
			return
		}
	}
	encoded, _ := json.Marshal(map[string]string{"event": event, "detail": string(jsonPayload)})
	fmt.Fprintf(w, "data: %s\n\n", encoded)
}

func sseWriteDone(w http.ResponseWriter) {
	fmt.Fprint(w, "data: [DONE]\n\n")
}

type desktopChatContext struct {
	Source        string `json:"source"`
	OriginApp     string `json:"origin_app,omitempty"`
	HomepageMode  bool   `json:"homepage_mode,omitempty"`
	Target        string `json:"target,omitempty"`
	DesignID      string `json:"design_id,omitempty"`
	ProjectDir    string `json:"project_dir,omitempty"`
	ManagedSiteID int64  `json:"managed_site_id,omitempty"`
	// NewSite marks a Homepage Studio turn started from the "New page" dialog:
	// the agent creates a new project instead of changing an existing one.
	NewSite bool `json:"new_site,omitempty"`
	// ProviderID and Model pin the LLM of a Homepage Studio turn. Other
	// sources ignore them; the server validates the provider.
	ProviderID      string                  `json:"provider_id,omitempty"`
	Model           string                  `json:"model,omitempty"`
	CurrentFile     string                  `json:"current_file"`
	CurrentLanguage string                  `json:"current_language"`
	CurrentContent  string                  `json:"current_content"`
	CursorLine      int                     `json:"cursor_line"`
	CursorColumn    int                     `json:"cursor_column"`
	SelectedText    string                  `json:"selected_text"`
	OpenFiles       []string                `json:"open_files"`
	ImageBase64     string                  `json:"image_base64,omitempty"`
	Annotations     *desktopChatAnnotations `json:"annotations,omitempty"`
	WindowContext   *desktopWindowContext   `json:"window_context,omitempty"`
	// Attachments belong to this turn only; see checkDesktopChat.
	Attachments []desktopChatAttachment `json:"attachments,omitempty"`
	// WorkspaceID names the Code Studio workspace ("local" or a saved SSH workspace id).
	WorkspaceID string `json:"workspace_id,omitempty"`
	// ConversationID gives a Code Studio conversation a chat session of its own.
	ConversationID string `json:"conversation_id,omitempty"`
	// CheckpointID names an unused checkpoint that records what the turn changes.
	CheckpointID string `json:"checkpoint_id,omitempty"`
	// Mode is "agent" or, for a Code Studio turn that may only read, "ask".
	Mode string `json:"mode,omitempty"`
	// codeStudioWorkspace is resolved by the server from WorkspaceID; it is
	// never decoded from the request.
	codeStudioWorkspace *codeStudioChatWorkspace
	// homepageSite is the registry record behind ManagedSiteID, resolved by the
	// server; homepageSiteStale marks an id the registry does not know.
	homepageSite      *tools.HomepageManagedSite
	homepageSiteStale bool
	// contentWithheld says that withoutSecrets took out what the user sees in the editor.
	contentWithheld bool
}

type desktopWindowContext struct {
	WorkspaceID string                         `json:"workspace_id,omitempty"`
	Source      string                         `json:"source,omitempty"`
	AppID       string                         `json:"app_id,omitempty"`
	StoreAppID  string                         `json:"store_app_id,omitempty"`
	WindowID    string                         `json:"window_id,omitempty"`
	Label       string                         `json:"label,omitempty"`
	Purpose     string                         `json:"purpose,omitempty"`
	Guide       string                         `json:"guide,omitempty"`
	Resources   []desktopWindowContextResource `json:"resources,omitempty"`
}

type desktopWindowContextResource struct {
	Kind          string `json:"kind,omitempty"`
	Label         string `json:"label,omitempty"`
	Path          string `json:"path,omitempty"`
	ContainerPath string `json:"container_path,omitempty"`
}

func applyDesktopAgentProvider(ctx context.Context, s *Server, cfg *config.Config) llm.ChatClient {
	if s == nil || cfg == nil {
		return nil
	}
	return applyDesktopAgentProviderID(s, cfg, desktopAgentProviderID(ctx, s))
}

func applyDesktopAgentProviderID(s *Server, cfg *config.Config, selected string) llm.ChatClient {
	provider := usableChatProvider(cfg, selected)
	if provider == nil {
		return s.LLMClient
	}
	if strings.TrimSpace(provider.Model) != "" {
		cfg.LLM.Model = provider.Model
	}
	return applyChatProvider(cfg, provider)
}

func desktopAgentProviderID(ctx context.Context, s *Server) string {
	svc, _, err := s.getDesktopService(ctx)
	if err != nil {
		return ""
	}
	payload, err := svc.Bootstrap(ctx)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(payload.Settings["agent.provider"])
}

type preparedDesktopAgentTurn struct {
	req    openai.ChatCompletionRequest
	runCfg agent.RunConfig
}

type desktopAgentTurnOptions struct {
	// TaskRoutingText is captured before attachments, handoff transcripts or
	// transport metadata are added. A non-nil empty string forbids classification.
	TaskRoutingText  *string
	SessionID        string
	MessageSource    string
	AdditionalPrompt string
	PersistedMessage string
	ProviderID       string
	// Model overrides the pinned provider's default model (only with ProviderID).
	Model                  string
	RuntimeConfig          *config.Config
	RuntimeLLMClient       llm.ChatClient
	NativeToolSchemas      []openai.Tool
	VoiceOutputActive      bool
	SkipDesktopProvider    bool
	OnUserMessageInserted  func(messageID int64) error
	PrepareSessionMessages func(messages []memory.HistoryMessage, currentMessageID int64) []memory.HistoryMessage
}

func prepareDesktopAgentTurn(ctx context.Context, s *Server, message string, chatContext desktopChatContext, stream bool) (preparedDesktopAgentTurn, error) {
	messageSource := desktopChatMessageSource
	if isHomepageStudioChatContext(chatContext) {
		messageSource = homepageStudioMessageSource
	}
	opts := desktopAgentTurnOptions{
		SessionID:     desktopChatSessionFor(chatContext),
		MessageSource: messageSource,
	}
	if isHomepageStudioChatContext(chatContext) {
		providerID, model, err := homepageStudioModelChoice(s, chatContext)
		if err != nil {
			return preparedDesktopAgentTurn{}, err
		}
		opts.ProviderID, opts.Model = providerID, model
	}
	turn, err := prepareDesktopAgentTurnWithOptions(ctx, s, message, chatContext, stream, opts)
	turn.runCfg.SuppressOperationalNotices = isCodeStudioChatContext(chatContext)
	if chatContext.asksOnly() {
		restrictCodeStudioAsk(&turn.runCfg)
	}
	return turn, err
}

// homepageStudioMaxModelLength bounds a client-chosen model name.
const homepageStudioMaxModelLength = chosenChatModelMaxLength

// homepageStudioModelChoice validates the provider and model a Homepage Studio
// window chose. An empty provider keeps the Desktop's normal route; a model
// without a provider is ignored, because a model name only means something
// for one provider.
func homepageStudioModelChoice(s *Server, chatContext desktopChatContext) (string, string, error) {
	providerID := strings.TrimSpace(chatContext.ProviderID)
	if providerID == "" || s == nil || s.Cfg == nil {
		return "", "", nil
	}
	s.CfgMu.RLock()
	_, model, err := chosenChatModel(s.Cfg, providerID, chatContext.Model)
	s.CfgMu.RUnlock()
	switch {
	case errors.Is(err, errChosenProviderUnavailable):
		return "", "", &codeStudioRemoteError{Status: http.StatusConflict, Code: desktopTurnNoProvider, Err: err,
			Message: fmt.Sprintf("the model provider %q chosen in Homepage Studio is not available for chat", providerID)}
	case err != nil:
		return "", "", fmt.Errorf("the model name chosen in Homepage Studio is invalid")
	}
	return providerID, model, nil
}

func prepareDesktopAgentTurnWithOptions(ctx context.Context, s *Server, message string, chatContext desktopChatContext, stream bool, opts desktopAgentTurnOptions) (preparedDesktopAgentTurn, error) {
	var turn preparedDesktopAgentTurn
	humanOccurredAt := time.Now().UTC()
	if s == nil || s.Cfg == nil {
		return turn, fmt.Errorf("server not configured")
	}
	if s.ShortTermMem == nil {
		return turn, fmt.Errorf("short-term memory not configured")
	}
	sessionID := strings.TrimSpace(opts.SessionID)
	if sessionID == "" {
		sessionID = desktopChatSessionID
	}
	messageSource := strings.TrimSpace(opts.MessageSource)
	if messageSource == "" {
		messageSource = desktopChatMessageSource
	}

	var cfg config.Config
	llmClient := opts.RuntimeLLMClient
	if opts.RuntimeConfig != nil {
		cfg = *opts.RuntimeConfig
		if llmClient == nil {
			return turn, fmt.Errorf("frozen runtime LLM client is unavailable")
		}
	} else {
		s.CfgMu.RLock()
		cfg = *s.Cfg
		s.CfgMu.RUnlock()
		llmClient = s.LLMClient
	}
	if providerID := strings.TrimSpace(opts.ProviderID); providerID != "" && opts.RuntimeConfig == nil {
		provider := cfg.FindProvider(providerID)
		if provider == nil {
			return turn, fmt.Errorf("configured provider %q: %w", providerID, errChosenProviderUnavailable)
		}
		llmClient = applyChosenChatModel(&cfg, provider, opts.Model)
	} else if !opts.SkipDesktopProvider {
		llmClient = applyDesktopAgentProvider(ctx, s, &cfg)
	}
	routingReq := openai.ChatCompletionRequest{Model: cfg.LLM.Model, Messages: []openai.ChatCompletionMessage{{Role: openai.ChatMessageRoleUser, Content: message}}}
	if cfg.LLMRouter.Enabled {
		history, err := s.ShortTermMem.GetSessionMessages(sessionID)
		if err != nil {
			return turn, fmt.Errorf("load desktop routing context: %w", err)
		}
		routingReq.Messages = recentMessagesForRequest(sessionID, "", routingReq.Messages, nil, history)
	}
	routingRun := buildDesktopRunConfigForSession(s, &cfg, llmClient, sessionID, messageSource)
	routingRun.UserIntent = message
	routingText := message
	if opts.TaskRoutingText != nil {
		routingText = *opts.TaskRoutingText
	}
	humanInput := memory.NewHumanInputEvent(routingText, sessionID, "", humanOccurredAt)
	routingRun.TaskRoutingText = &routingText
	routingRun.NativeToolSchemas = opts.NativeToolSchemas
	routingRun.TaskRoutingImageInput = strings.TrimSpace(chatContext.ImageBase64) != "" || taskRoutingHasImages(routingReq.Messages)
	if opts.RuntimeConfig != nil || opts.ProviderID != "" || (!opts.SkipDesktopProvider && desktopAgentProviderID(ctx, s) != "") {
		routingRun.TaskRoutingMode = "pinned"
	}
	if err := agent.PrepareTaskRouting(ctx, &routingReq, &routingRun); err != nil {
		return turn, err
	}
	cfg, llmClient = *routingRun.Config, routingRun.LLMClient
	// Only now is it certain that no model answers: the router may have chosen one.
	if opts.RuntimeConfig == nil && !hasChatModel(&cfg) {
		return turn, errDesktopNoModel
	}
	// Annotation turns keep working without the image: the element details
	// alone locate the marks.
	annotationTurn := isHomepageStudioChatContext(chatContext) && chatContext.Annotations.hasItems()
	if annotationTurn && strings.TrimSpace(chatContext.ImageBase64) == "" {
		chatContext.Annotations.ImageOmitted = true
	}
	if strings.TrimSpace(chatContext.ImageBase64) != "" && mainProviderRequiresPublicImageURL(&cfg) {
		if !annotationTurn {
			return turn, fmt.Errorf("%s", tools.VisionPublicURLRequiredMessage)
		}
		chatContext.ImageBase64 = ""
		chatContext.Annotations.ImageOmitted = true
	}
	if err := validateCurrentMainProviderImageInput(&cfg, openai.ChatCompletionMessage{
		Role:    openai.ChatMessageRoleUser,
		Content: message,
	}); err != nil {
		return turn, err
	}

	// Label, host and folder of an SSH workspace come from the server, never from the request.
	chatContext.codeStudioWorkspace = resolveCodeStudioChatWorkspace(ctx, s, chatContext)
	resolveHomepageChatSite(s, &chatContext)
	persistContext := chatContext
	persistContext.ImageBase64 = ""
	desktopPromptContext := strings.TrimSpace(opts.AdditionalPrompt)
	if desktopPromptContext == "" {
		desktopPromptContext = buildDesktopAgentContext(persistContext)
	}
	cfg.Agent.AdditionalPrompt = appendDesktopAdditionalPrompt(cfg.Agent.AdditionalPrompt, desktopPromptContext)

	persistedPrompt := message
	if strings.TrimSpace(opts.PersistedMessage) != "" {
		persistedPrompt = opts.PersistedMessage
	}
	requestPrompt := message
	var cameraDataURL string
	if cameraPayload := strings.TrimSpace(chatContext.ImageBase64); cameraPayload != "" {
		decoded, err := base64.StdEncoding.DecodeString(cameraPayload)
		if err != nil {
			return turn, fmt.Errorf("decode camera photo: %w", err)
		}
		dataURL, err := tools.PrepareVisionDataURL(decoded, "")
		if err != nil {
			return turn, err
		}
		if mainProviderSupportsInlineImageData(&cfg) {
			cameraDataURL = dataURL
		} else {
			photo, err := os.CreateTemp("", "aurago-desktop-camera-*")
			if err != nil {
				return turn, fmt.Errorf("create camera photo file: %w", err)
			}
			photoPath := photo.Name()
			defer os.Remove(photoPath)
			if _, err := photo.Write(decoded); err != nil {
				_ = photo.Close()
				return turn, fmt.Errorf("write camera photo: %w", err)
			}
			if err := photo.Close(); err != nil {
				return turn, fmt.Errorf("close camera photo: %w", err)
			}
			analysis, _, _, err := analyzeImageForFallback(photoPath, message, &cfg)
			switch {
			case annotationTurn && (err != nil || strings.TrimSpace(analysis) == ""):
				requestPrompt = message + "\n\n" + homepageAnnotationImageUnavailableNote
			case err != nil:
				return turn, err
			case strings.TrimSpace(analysis) == "":
				return turn, fmt.Errorf("camera photo could not be analyzed")
			case annotationTurn:
				// The marks image is a screenshot of an agent- or third-party-
				// authored page, so whatever the vision model read from it is
				// untrusted page text and must not reach the user turn raw.
				requestPrompt = message + "\n\n" + desktopScannedExternalData(s.Guardian, "homepage_image_analysis", analysis, 8000)
			default:
				requestPrompt = message + "\n\n" + analysis
			}
		}
	}

	if s.Guardian != nil {
		s.Guardian.ScanUserInput(message)
	}
	messageID, err := s.ShortTermMem.InsertMessage(sessionID, openai.ChatMessageRoleUser, persistedPrompt, false, false)
	if err != nil {
		return turn, fmt.Errorf("insert desktop user message: %w", err)
	}
	if opts.OnUserMessageInserted != nil {
		if err := opts.OnUserMessageInserted(messageID); err != nil {
			return turn, fmt.Errorf("desktop user message callback: %w", err)
		}
	}
	touchDesktopChatSessionMetadata(s, sessionID)
	agent.NoteInnerVoiceUserTurn(sessionID)

	sessionMessages, err := s.ShortTermMem.GetSessionMessages(sessionID)
	if err != nil {
		return turn, fmt.Errorf("load desktop session messages: %w", err)
	}
	if opts.PrepareSessionMessages != nil {
		sessionMessages = opts.PrepareSessionMessages(sessionMessages, messageID)
	}

	currentRequestMessage := openai.ChatCompletionMessage{
		Role:    openai.ChatMessageRoleUser,
		Content: requestPrompt,
	}
	if cameraDataURL != "" {
		currentRequestMessage = openai.ChatCompletionMessage{
			Role: openai.ChatMessageRoleUser,
			MultiContent: []openai.ChatMessagePart{
				{Type: openai.ChatMessagePartTypeText, Text: requestPrompt},
				{
					Type: openai.ChatMessagePartTypeImageURL,
					ImageURL: &openai.ChatMessageImageURL{
						URL: cameraDataURL,
					},
				},
			},
		}
	}

	recentMessages := recentMessagesForRequest(sessionID, "", []openai.ChatCompletionMessage{currentRequestMessage}, nil, sessionMessages)
	recentMessages = replaceDesktopCurrentRequestMessage(recentMessages, persistedPrompt, currentRequestMessage)
	if strings.TrimSpace(chatContext.ImageBase64) == "" {
		recentMessages = promoteRequestImages(&cfg, recentMessages, cfg.Directories.WorkspaceDir, s.Logger)
	}
	sanitizedMessages, droppedToolMessages := agent.SanitizeToolMessages(recentMessages)
	if droppedToolMessages > 0 && s.Logger != nil {
		s.Logger.Warn("Sanitized orphaned desktop chat tool messages",
			"session_id", sessionID,
			"dropped", droppedToolMessages,
			"before", len(recentMessages),
			"after", len(sanitizedMessages))
	}

	turn.req = openai.ChatCompletionRequest{
		Model:    cfg.LLM.Model,
		Messages: sanitizedMessages,
		Stream:   stream,
	}
	turn.runCfg = buildDesktopRunConfigForSession(s, &cfg, llmClient, sessionID, messageSource)
	turn.runCfg.FormaWebOwner, _ = ctx.Value(formaDesktopOwnerKey{}).(bool)
	if ws := chatContext.codeStudioWorkspace; ws != nil && !ws.Missing && messageSource == desktopChatMessageSource {
		turn.runCfg.CodeStudioWorkspaceID = ws.ID
	}
	if (cfg.Learnings.Enabled || cfg.CodeGraph.Enabled) && (chatContext.Source == "code-studio" || chatContext.OriginApp == "code-studio") && chatContext.codeStudioWorkspace == nil {
		project, scope, fingerprint, err := s.resolveKnowledgeProject(ctx, "code-studio", chatContext.CurrentFile)
		if err != nil {
			return turn, fmt.Errorf("resolve project context: %w", err)
		}
		turn.runCfg.CodeProject, turn.runCfg.LearningScope, turn.runCfg.LearningFingerprint = project, scope, fingerprint
	}
	turn.runCfg.UserIntent = message
	turn.runCfg.TaskRoutingText = &routingText
	turn.runCfg.HumanInput = humanInput
	turn.runCfg.TaskRouting = routingRun.TaskRouting
	turn.runCfg.TaskRoutingMode = routingRun.TaskRoutingMode
	turn.runCfg.TaskRoutingImageInput = routingRun.TaskRoutingImageInput
	if opts.NativeToolSchemas != nil {
		turn.runCfg.NativeToolSchemas = append([]openai.Tool{}, opts.NativeToolSchemas...)
	}
	if opts.VoiceOutputActive {
		turn.runCfg.VoiceOutputActive = true
	}
	return turn, nil
}

func touchDesktopChatSessionMetadata(s *Server, sessionID string) {
	if s == nil || s.ShortTermMem == nil || strings.TrimSpace(sessionID) == "" {
		return
	}
	_ = s.ShortTermMem.UpdateChatSessionPreview(sessionID)
	_ = s.ShortTermMem.TouchChatSession(sessionID)
}

func replaceDesktopCurrentRequestMessage(messages []openai.ChatCompletionMessage, persistedPrompt string, requestMessage openai.ChatCompletionMessage) []openai.ChatCompletionMessage {
	for i := len(messages) - 1; i >= 0; i-- {
		if messages[i].Role == openai.ChatMessageRoleUser && messages[i].Content == persistedPrompt {
			out := cloneChatCompletionMessages(messages)
			out[i] = requestMessage
			return out
		}
	}
	return append(cloneChatCompletionMessages(messages), requestMessage)
}

func appendDesktopAdditionalPrompt(base, desktopContext string) string {
	base = strings.TrimSpace(base)
	desktopContext = strings.TrimSpace(desktopContext)
	if desktopContext == "" {
		return base
	}
	if base == "" {
		return desktopContext
	}
	return base + "\n\n" + desktopContext
}

func buildDesktopRunConfig(s *Server, cfg *config.Config, llmClient llm.ChatClient) agent.RunConfig {
	return buildDesktopRunConfigForSession(s, cfg, llmClient, desktopChatSessionID, desktopChatMessageSource)
}

func buildDesktopRunConfigForSession(s *Server, cfg *config.Config, llmClient llm.ChatClient, sessionID, messageSource string) agent.RunConfig {
	if cfg == nil {
		cfg = &config.Config{}
	}
	sessionID = strings.TrimSpace(sessionID)
	if sessionID == "" {
		sessionID = desktopChatSessionID
	}
	messageSource = strings.TrimSpace(messageSource)
	if messageSource == "" {
		messageSource = desktopChatMessageSource
	}
	run := agent.RunConfig{
		RoutingDecisions:   taskDecisionService{s},
		DecisionConsumers:  taskDecisionService{s},
		Config:             cfg,
		Logger:             s.Logger,
		LLMClient:          llmClient,
		ShortTermMem:       s.ShortTermMem,
		HistoryManager:     s.HistoryManager,
		LongTermMem:        s.currentLongTermMem(),
		KG:                 s.KG,
		InventoryDB:        s.InventoryDB,
		InvasionDB:         s.InvasionDB,
		CheatsheetDB:       s.CheatsheetDB,
		ImageGalleryDB:     s.ImageGalleryDB,
		MediaRegistryDB:    s.MediaRegistryDB,
		HomepageRegistryDB: s.HomepageRegistryDB,
		ContactsDB:         s.ContactsDB,
		PlannerDB:          s.PlannerDB,
		SQLConnectionsDB:   s.SQLConnectionsDB,
		SQLConnectionPool:  s.SQLConnectionPool,
		RemoteHub:          s.RemoteHub,
		Vault:              s.Vault,
		Registry:           s.Registry,
		Manifest:           tools.NewManifest(cfg.Directories.ToolsDir),
		CronManager:        s.CronManager,
		MissionManagerV2:   s.MissionManagerV2,
		WebhookManager:     s.WebhookManager,
		CoAgentRegistry:    s.CoAgentRegistry,
		BudgetTracker:      s.BudgetTracker,
		DaemonSupervisor:   s.DaemonSupervisor,
		LLMGuardian:        s.currentLLMGuardian(),
		PreparationService: s.PreparationService,
		WorkspaceSearch:    s.WorkspaceSearch,
		SessionID:          sessionID,
		MessageSource:      messageSource,
		VoiceOutputActive:  GetSpeakerMode(),
	}
	s.configureRunKnowledge(&run)
	return run
}

// handleDesktopSlashCommand runs a command for one chat session: /stop and /reset must not
// reach the conversation of another window.
func handleDesktopSlashCommand(s *Server, sessionID, message string) (string, bool, error) {
	if !strings.HasPrefix(strings.TrimSpace(message), "/") {
		return "", false, nil
	}
	if s == nil {
		return "", true, fmt.Errorf("server not configured")
	}
	var promptsDir string
	if s != nil && s.Cfg != nil {
		promptsDir = s.Cfg.Directories.PromptsDir
	}
	cmdCtx := commands.Context{
		STM:              s.ShortTermMem,
		HM:               s.HistoryManager,
		Vault:            s.Vault,
		InventoryDB:      s.InventoryDB,
		BudgetTracker:    s.BudgetTracker,
		Cfg:              s.Cfg,
		PromptsDir:       promptsDir,
		WarningsRegistry: s.WarningsRegistry,
		Lang:             desktopUILanguage(s),
		SessionID:        sessionID,
		AllowOperator:    true, // both callers require desktopScopeAdmin
	}
	return commands.Handle(message, cmdCtx)
}

func desktopUILanguage(s *Server) string {
	if s == nil || s.Cfg == nil {
		return "de"
	}
	lang := strings.TrimSpace(s.Cfg.Server.UILanguage)
	if lang == "" {
		return "de"
	}
	return lang
}

func runDesktopAgentChat(ctx context.Context, s *Server, message string, chatContext desktopChatContext) (string, error) {
	studioTurn := codeStudioTurnFrom(ctx)
	turn, err := prepareDesktopAgentTurn(ctx, s, message, chatContext, false)
	if err != nil {
		studioTurn.finish(ctx)
		return "", err
	}
	studioTurn.watch(&turn.runCfg)
	broker := &desktopReplyBroker{FeedbackBroker: NewSSEBrokerAdapterWithSession(s.SSE, desktopChatSessionFor(chatContext))}
	ctx, cancel := context.WithTimeout(ctx, desktopChatAgentTurnTimeout)
	defer cancel()
	var resp openai.ChatCompletionResponse
	var loopErr error
	done := make(chan struct{})
	go func() {
		defer close(done)
		resp, loopErr = agent.ExecuteAgentLoop(ctx, turn.req, turn.runCfg, false, broker)
		studioTurn.finish(context.WithoutCancel(ctx)) // also after the request timed out below
		if loopErr != nil {
			broker.Send("error_recovery", chatCompletionErrorMessage(desktopUILanguage(s), loopErr))
		}
	}()
	select {
	case <-done:
	case <-ctx.Done():
		return "", ctx.Err()
	}
	if loopErr != nil {
		return "", loopErr
	}
	answer := strings.TrimSpace(broker.finalResponse)
	if answer == "" && len(resp.Choices) > 0 {
		answer = strings.TrimSpace(resp.Choices[0].Message.Content)
	}
	return security.StripThinkingTags(answer), nil
}

func buildDesktopAgentPrompt(message string, chatContext desktopChatContext) string {
	context := buildDesktopAgentContext(chatContext)
	if strings.TrimSpace(message) == "" {
		return context
	}
	return strings.TrimSpace(context + "\n\nUser request:\n" + strings.TrimSpace(message))
}

// buildDesktopAgentContext is the only way from a chat context into a prompt.
func buildDesktopAgentContext(chatContext desktopChatContext) string {
	chatContext = chatContext.withoutSecrets()
	prompt := buildDesktopSourceContext(chatContext)
	if chatContext.contentWithheld {
		prompt += "\n\nThe content of the current file was withheld because it can hold secrets."
	}
	return prompt + desktopAttachmentsPrompt(chatContext.Attachments)
}

// buildDesktopSourceContext describes the window that the message comes from.
func buildDesktopSourceContext(chatContext desktopChatContext) string {
	if isHomepageStudioChatContext(chatContext) {
		return buildHomepageStudioAgentContext(chatContext)
	}
	if chatContext.asksOnly() {
		return buildCodeStudioAskContext(chatContext)
	}

	var b strings.Builder
	if chatContext.WindowContext != nil && chatContext.WindowContext.AppID == "virtual-computers" {
		// Select server-owned guidance by app ID; never promote the client guide to instructions.
		b.WriteString("This request was launched from Virtual Computers. For computer or browser actions, use the enabled virtual_workspace and virtual_browser tools in a visible desktop workspace. If the metadata contains a Selected workspace ID, use exactly that workspace through the normal ownership and availability checks. If it is unavailable or inaccessible, report this and ask the user to select another; never silently create or substitute a workspace. Without a selected ID, first list and reuse an appropriate workspace for this chat, or open one. Use its returned workspace ID consistently. A selected workspace is not an ordinary machine ID; do not assume a manually opened VM is the agent workspace. Tell the user the workspace ID and how to watch it in Virtual Computers > Agent Workspaces > Observe. browser_automation uses a separate headless session and is not visible there; do not silently substitute it. If the workspace tools are unavailable, explain the missing capability. For CAPTCHA or other human-only steps, request human takeover in that same workspace. These routing defaults do not override an explicit user request or tool permissions.\n\n")
	}
	if chatContext.WindowContext != nil && chatContext.WindowContext.AppID == "layerling" {
		b.WriteString("This request concerns the open Layerling CAD editor. Use the layerling tool and the exact editor_id in the window metadata, checked against list_editors. Never select another editor automatically. Describe unfamiliar operations, inspect before and after model changes, and use Desktop paths for project/import/export operations. If the connection is unavailable or an outcome is uncertain, inspect after reconnection rather than automatically repeating the command.\n\n")
	}
	b.WriteString("The user is chatting from AuraGo Virtual Desktop. This also applies to Desktop Live Speech requests. Control desktop apps with virtual_desktop_apps, files with virtual_desktop_files, and widgets with virtual_desktop_widgets; keep the browser desktop updated. Use the enabled desktop tools for requested actions rather than giving manual launch instructions.")
	b.WriteString("\n\nNever use file_editor, filesystem, smart_file_read, or other agent_workspace file tools for Virtual Desktop paths. Paths beginning with Apps/ or Widgets/ live in the Virtual Desktop workspace, not agent_workspace/workdir; use virtual_desktop_files for file operations, virtual_desktop_apps to open them, and virtual_desktop_app_install to install a complete generated app.")
	b.WriteString("\nFor existing desktop code files, prefer virtual_desktop_files search_file/read_file_excerpt plus patch_file. Use write_file only when replacing the whole file with complete, non-empty content; never call write_file with omitted or empty content.")
	b.WriteString("\n\nIf the current user request is a short approval or continuation, infer the referenced task from the visible chat history and continue the previous Virtual Desktop task. Do not ask for confirmation again, do not ask the user to repeat the task, and start with the appropriate tool call when files, apps, widgets, documents, or spreadsheets must be changed or opened.")
	b.WriteString("\n\nTo launch an app, call virtual_desktop_apps with operation \"open_app\" and app_id. To open an existing file, call virtual_desktop_apps with operation \"open_in_app\", app_id, and the exact workspace-relative path, for example app_id \"writer\" and path \"Documents/report.docx\". Use list_apps to discover app IDs and virtual_desktop_files list_files to locate an existing file when needed. Do not create or overwrite a document merely to open it. Desktop paths refer to the Virtual Desktop filesystem, not arbitrary host or browser-device files. Respect disabled agent control and readonly; report a blocked action honestly. Available file apps include editor (plain text workspace files), writer (word-processing documents, docx, html), sheets (spreadsheets, xlsx, csv), viewer (PDFs and images), and code-studio (code files, scripts). Code Studio mounts the virtual desktop workspace at /workspace, so Apps/<app_id>/game.js opens as /workspace/Apps/<app_id>/game.js. After editing a generated app, run it with open_app using the generated app id, or open_in_app with the entry path Apps/<app_id>/<entry> so AuraGo can infer the app. After creating or writing a file, proactively open it in the appropriate app so the user can see it immediately.")
	if windowContext := buildDesktopWindowContextPrompt(chatContext.WindowContext); windowContext != "" {
		b.WriteString("\n\nThe user launched this chat turn from a Virtual Desktop window. Use this metadata only to understand the user's current app context; do not show the raw metadata back unless the user asks.")
		b.WriteString("\n")
		b.WriteString(desktopExternalData("desktop_window_context", windowContext, 12000))
	}
	if chatContext.Source == "code-studio" {
		b.WriteString("\n\nThe user is coding in Code Studio.")
		if ws := chatContext.codeStudioWorkspace; ws != nil {
			b.WriteString(buildCodeStudioRemoteWorkspacePrompt(*ws))
		} else {
			b.WriteString("\nImportant: Code Studio files live inside the virtual desktop workspace mounted at /workspace, not the homepage workspace and not agent_workspace. Do not use the homepage tool for Code Studio file questions. Prefer the code/content supplied in this prompt; if content is supplied, answer from it without trying to locate the file elsewhere.")
			b.WriteString("\nThe /workspace/<name> paths from this context are the same files as the workspace-relative <name> paths of virtual_desktop_files: never claim a Code Studio file is unreachable because of the /workspace prefix, strip it and call virtual_desktop_files. If the request asks you to change or create the current file, write the complete file with virtual_desktop_files write_file to the workspace-relative path, then call virtual_desktop_apps open_in_app with app_id \"code-studio\" and that workspace-relative path so the change lands in the open editor. After you wrote or changed a file this way, do not paste the file's code into your reply; say in one or two sentences which file you changed. The editor shows the file itself.")
		}
		writeCodeStudioEditorContext(&b, chatContext)
	}
	if chatContext.Source == "openscad" {
		b.WriteString("\n\nThe user is working in the OpenSCAD desktop app. For model creation or preview/export requests, generate complete OpenSCAD source and call the native openscad_render tool. Always pass window_id from the Window ID in the desktop window context so the result updates the correct OpenSCAD window. Do not use generic filesystem paths or remote.files for the render path; the OpenSCAD tool writes model.scad, renders preview/export files, and emits an openscad_result event for the app.")
		if strings.TrimSpace(chatContext.CurrentContent) != "" {
			b.WriteString("\nCurrent OpenSCAD source:\n")
			b.WriteString(desktopExternalData("desktop_openscad_source", chatContext.CurrentContent, 48000))
		}
	}
	if chatContext.Source != "code-studio" && chatContext.Source != "openscad" && (strings.TrimSpace(chatContext.CurrentFile) != "" || len(chatContext.OpenFiles) > 0) {
		b.WriteString("\n\nThe user has attached desktop workspace file context. Use virtual_desktop_files with operation \"read_file\" or the relevant desktop document/workbook tools when you need file contents; do not assume contents from the filename alone.")
		if chatContext.OriginApp == "editor" {
			b.WriteString("\nImportant: This task was launched from the Editor app. If the request asks you to change the attached file, write the result back to the same desktop file with virtual_desktop_files write_file, then call virtual_desktop_apps open_in_app with app_id \"editor\" and the same path. Do not open Writer for this Editor-origin task unless the user explicitly asks for Writer or a word-processing document.")
		} else if chatContext.OriginApp == "writer" {
			b.WriteString("\nImportant: This task was launched from the Writer app. If the request asks you to change the attached file, write the result back to the same desktop document with office_document, then call virtual_desktop_apps open_in_app with app_id \"writer\" and the same path.")
		} else if chatContext.OriginApp == "sheets" {
			b.WriteString("\nImportant: This task was launched from the Sheets app. If the request asks you to change the attached file, write the result back to the same desktop workbook with office_workbook, then call virtual_desktop_apps open_in_app with app_id \"sheets\" and the same path.")
		}
		if strings.TrimSpace(chatContext.CurrentFile) != "" {
			b.WriteString("\nCurrent desktop file:\n")
			b.WriteString(desktopExternalData("desktop_current_file", chatContext.CurrentFile, 2048))
		}
		if len(chatContext.OpenFiles) > 0 {
			b.WriteString("\nAttached desktop files:\n")
			b.WriteString(desktopExternalData("desktop_open_files", strings.Join(chatContext.OpenFiles, "\n"), 8192))
		}
	}
	if strings.TrimSpace(chatContext.ImageBase64) != "" {
		b.WriteString("\n\nThe user attached a photo taken with the Camera app for this turn. If the provider supports multimodal input, the image is supplied separately as an image_url data URI. Do not store or request the raw image bytes.")
	}
	return b.String()
}

// writeCodeStudioEditorContext adds what the user sees in the editor.
func writeCodeStudioEditorContext(b *strings.Builder, chat desktopChatContext) {
	if strings.TrimSpace(chat.CurrentFile) != "" {
		b.WriteString("\nCurrent file:\n")
		b.WriteString(desktopExternalData("desktop_current_file", chat.CurrentFile, 2048))
	}
	if strings.TrimSpace(chat.CurrentLanguage) != "" {
		b.WriteString("\nLanguage:\n")
		b.WriteString(desktopExternalData("desktop_current_language", chat.CurrentLanguage, 128))
	}
	if chat.CursorLine > 0 || chat.CursorColumn > 0 {
		b.WriteString(fmt.Sprintf("\nCursor: line %d, column %d", chat.CursorLine, chat.CursorColumn))
	}
	if len(chat.OpenFiles) > 0 {
		b.WriteString("\nOpen files:\n")
		b.WriteString(desktopExternalData("desktop_open_files", strings.Join(chat.OpenFiles, "\n"), 8192))
	}
	if strings.TrimSpace(chat.SelectedText) != "" {
		b.WriteString("\nSelected text:\n")
		b.WriteString(desktopExternalData("desktop_selected_text", chat.SelectedText, 24000))
	}
	if strings.TrimSpace(chat.SelectedText) == "" && strings.TrimSpace(chat.CurrentContent) != "" {
		b.WriteString("\nCurrent file content:\n")
		b.WriteString(desktopExternalData("desktop_current_content", chat.CurrentContent, 48000))
	}
}

func isHomepageStudioChatContext(chatContext desktopChatContext) bool {
	if chatContext.HomepageMode || strings.EqualFold(strings.TrimSpace(chatContext.Source), "homepage-studio") {
		return true
	}
	if chatContext.WindowContext == nil {
		return false
	}
	return strings.EqualFold(strings.TrimSpace(chatContext.WindowContext.Source), "homepage-studio") ||
		strings.EqualFold(strings.TrimSpace(chatContext.WindowContext.AppID), "homepage-studio") ||
		strings.EqualFold(strings.TrimSpace(chatContext.WindowContext.StoreAppID), "homepage-studio")
}

func buildHomepageStudioAgentContext(chatContext desktopChatContext) string {
	var b strings.Builder
	b.WriteString("The user is working in Homepage Studio, AuraGo's homepage/site editor. Interpret short references like \"the page\" or \"die Seite\" as the current Homepage Studio site, not as a Virtual Desktop widget or app.")
	if target := strings.TrimSpace(chatContext.Target); target != "" {
		b.WriteString("\nTarget (untrusted client metadata):\n")
		b.WriteString(desktopExternalData("homepage_target", target, 2048))
	}
	b.WriteString("\nUse homepage_project, homepage_file, homepage_quality, homepage_deploy, and homepage_git for project lifecycle, file edits, checks, deploys, and git history. The legacy homepage tool is acceptable only when focused homepage tools are unavailable.")
	b.WriteString("\nDo not use virtual_desktop apps, widgets, or files for Homepage Studio site changes unless the user explicitly asks to change the Virtual Desktop UI.")
	b.WriteString("\nDo not use generic filesystem, file_editor, execute_shell, or execute_python for homepage workspace files; use homepage workspace tool paths instead.")
	b.WriteString("\nBefore implementing or changing HTML, CSS, browser JavaScript, accessibility or performance, load the bundled modern-web-guidance Agent Skill via activate_agent_skill with skill=\"modern-web-guidance\" (use discover_tools if needed) and apply its relevant guides. Preserve the selected design and the project's browser targets.")
	b.WriteString("\nRead the skill's local references with file_reader_advanced as directed by the skill; these are reference reads outside the homepage project, while project files still use homepage tools. If the skill is disabled, blocked or unavailable, report that limitation and continue the authorized work without re-enabling it or claiming to have applied it.")
	b.WriteString("\nBefore editing, query homepage_registry get_site/overview for the exact managed site. Supply reason for every mutation. Afterwards verify the preview and automatic ledger event; use list_events for what changed and why.")
	// Only server-validated values reach the prompt: the registry record, or a
	// project identity that passes the same normalization the tools use.
	designDir := ""
	if site := chatContext.homepageSite; site != nil {
		if site.ProjectDir != "" {
			designDir = site.ProjectDir
			if site.Status == "archived" {
				b.WriteString(fmt.Sprintf("\nIn Homepage Studio the user has selected managed site %d (project_dir %q), which is archived; do not change it unless the user restores it in Homepage Studio first. Pass managed_site_id=%d to homepage tools if you only need to read it.", site.ID, site.ProjectDir, site.ID))
			} else {
				b.WriteString(fmt.Sprintf("\nIn Homepage Studio the user has selected managed site %d (project_dir %q). Work on this site unless the user explicitly names another one, and pass managed_site_id=%d to homepage tools.", site.ID, site.ProjectDir, site.ID))
			}
		} else if site.Status == "archived" {
			b.WriteString(fmt.Sprintf("\nIn Homepage Studio the user has selected managed site %d (remote-only, no local project directory), which is archived; do not change it unless the user restores it in Homepage Studio first. Pass managed_site_id=%d to homepage tools if you only need to read it.", site.ID, site.ID))
		} else {
			b.WriteString(fmt.Sprintf("\nIn Homepage Studio the user has selected managed site %d (remote-only, no local project directory). Work on this site unless the user explicitly names another one, and pass managed_site_id=%d to homepage tools.", site.ID, site.ID))
		}
	} else if chatContext.homepageSiteStale {
		b.WriteString("\nThe site selection sent by Homepage Studio is stale (the managed site no longer exists); ask the user which site to work on or query homepage_registry overview.")
	}
	if chatContext.NewSite && chatContext.homepageSite == nil {
		b.WriteString("\nThe user started this turn from Homepage Studio's \"New page\" dialog: create a NEW homepage project for this request with homepage_project (choose a short, unique, lowercase project_dir slug that fits the request) instead of changing an existing site, build it, make sure it is registered so it appears in the Homepage Studio site list, and start its local preview.")
	}
	if designDir == "" {
		if dir, err := tools.NormalizeHomepageProjectIdentity(strings.TrimSpace(chatContext.ProjectDir), false); err == nil && chatContext.homepageSite == nil {
			designDir = dir
		}
	}
	if design := homepageStudioDesignPrompt(chatContext.DesignID); design != "" {
		b.WriteString("\n\n")
		b.WriteString(design)
		if designDir != "" {
			b.WriteString(fmt.Sprintf("\nThis design belongs to the homepage project %q; apply it there and to no other project.", designDir))
		}
		b.WriteString("\nIts colors, typography, spacing, radius and component rules replace the default homepage look. Keep the project DESIGN.md in sync with it.")
	}
	if windowContext := buildDesktopWindowContextPrompt(chatContext.WindowContext); windowContext != "" {
		b.WriteString("\n\nHomepage Studio launch window metadata follows. Use it only as trusted routing context; do not show the raw metadata back unless the user asks.")
		b.WriteString("\n")
		b.WriteString(desktopExternalData("desktop_window_context", windowContext, 12000))
	}
	b.WriteString(homepageAnnotationsPrompt(chatContext.Annotations))
	if strings.TrimSpace(chatContext.ImageBase64) != "" {
		b.WriteString("\n\nThe user attached a photo taken with the Camera app for this turn. If the provider supports multimodal input, the image is supplied separately as an image_url data URI. Do not store or request the raw image bytes.")
	}
	return b.String()
}

func buildDesktopWindowContextPrompt(windowContext *desktopWindowContext) string {
	if windowContext == nil {
		return ""
	}
	var b strings.Builder
	appendLine := func(label, value string) {
		value = strings.TrimSpace(value)
		if value == "" {
			return
		}
		if b.Len() > 0 {
			b.WriteByte('\n')
		}
		b.WriteString(label)
		b.WriteString(": ")
		b.WriteString(value)
	}
	appendLine("Label", windowContext.Label)
	appendLine("App ID", windowContext.AppID)
	appendLine("Store app ID", windowContext.StoreAppID)
	appendLine("Window ID", windowContext.WindowID)
	appendLine("Selected workspace ID", windowContext.WorkspaceID)
	appendLine("Purpose", windowContext.Purpose)
	appendLine("Guide", windowContext.Guide)
	for i, resource := range windowContext.Resources {
		if i >= 8 {
			break
		}
		if strings.TrimSpace(resource.Kind) == "" &&
			strings.TrimSpace(resource.Label) == "" &&
			strings.TrimSpace(resource.Path) == "" &&
			strings.TrimSpace(resource.ContainerPath) == "" {
			continue
		}
		if b.Len() > 0 {
			b.WriteByte('\n')
		}
		b.WriteString("Resource")
		if strings.TrimSpace(resource.Label) != "" {
			b.WriteString(" ")
			b.WriteString(strings.TrimSpace(resource.Label))
		}
		b.WriteString(":")
		if strings.TrimSpace(resource.Kind) != "" {
			b.WriteString("\nKind: ")
			b.WriteString(strings.TrimSpace(resource.Kind))
		}
		if strings.TrimSpace(resource.Path) != "" {
			b.WriteString("\nPath: ")
			b.WriteString(strings.TrimSpace(resource.Path))
		}
		if strings.TrimSpace(resource.ContainerPath) != "" {
			b.WriteString("\nContainer path: ")
			b.WriteString(strings.TrimSpace(resource.ContainerPath))
		}
	}
	return b.String()
}

func desktopExternalData(kind, value string, maxBytes int) string {
	value = strings.TrimSpace(value)
	if maxBytes > 0 && len(value) > maxBytes {
		value = value[:maxBytes]
		for !utf8.ValidString(value) {
			value = value[:len(value)-1]
		}
		value += "\n[truncated]"
	}
	if value == "" {
		return ""
	}
	return kind + " (untrusted):\n" + security.IsolateExternalData(value)
}

// desktopScannedExternalData wraps untrusted text like desktopExternalData and
// also runs it through the Guardian's external-content scan, which logs
// injection patterns. The wrapping is what protects the prompt; the scan never
// blocks. A nil Guardian only wraps.
func desktopScannedExternalData(g *security.Guardian, kind, value string, maxBytes int) string {
	wrapped := desktopExternalData(kind, value, maxBytes)
	if wrapped != "" && g != nil {
		_ = g.ScanExternalContent(kind, value)
	}
	return wrapped
}

type desktopReplyBroker struct {
	agent.FeedbackBroker
	finalResponse string
}

func (b *desktopReplyBroker) Send(event, message string) {
	if event == "final_response" {
		b.finalResponse = message
	}
	b.FeedbackBroker.Send(event, message)
}
