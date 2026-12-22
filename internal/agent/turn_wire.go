package agent

import (
	"crypto/sha256"
	"encoding/json"
	"log/slog"
	"strconv"
	"strings"
	"time"

	"aurago/internal/llm"

	"github.com/sashabaranov/go-openai"
)

// The system prompt carries volatile per-turn data (memories, time, persona).
// Sent as message 0 it would rewrite the provider prefix cache on every request.
// turnWire therefore sends a copy of the request in which message 0 ends before
// "# TURN CONTEXT", the rest travels as its own system message directly before
// the current user message, and the time of later loop requests is appended to
// the newest message and then kept there. The request itself (history,
// checkpoint, database) never contains any of this.

type turnWireMode uint8

const (
	// wireOff sends the request as it is: today's layout.
	wireOff turnWireMode = iota
	// wireRelocated moves the turn context behind the history.
	wireRelocated
)

const (
	// turnWireBaseReserve covers the additional message, the split slack, the
	// "# NOW" section and up to three notice labels added by a transport.
	turnWireBaseReserve = 128
	// turnWireStampReserve covers one clock line.
	turnWireStampReserve = 48

	turnNowHeading     = "# NOW"
	runtimeClockPrefix = "[Runtime clock: "

	conversationRecallHeader = "[RELEVANT_CONVERSATION_CONTEXT]"
)

// turnWire holds the wire layout of one agent run.
type turnWire struct {
	mode     turnWireMode
	released bool   // the run started relocated and returned to today's layout
	reserve  int    // tokens added to the current request budget
	turnNow  string // time of the turn block; fixed once loop messages follow
	stamps   map[string]string
}

// newTurnWire relocates for runs with a generated prompt. Prepared and stable
// prompts are one fixed contract and travel unchanged.
func newTurnWire(run RunConfig) *turnWire {
	w := &turnWire{mode: wireRelocated, stamps: make(map[string]string)}
	if run.PreparedPrompt != nil || run.StableSystemPrompt {
		w.mode = wireOff
	}
	return w
}

func (w *turnWire) relocated() bool { return w.mode == wireRelocated }

// addReserve keeps room for what compose adds to the request.
func (w *turnWire) addReserve(b *RequestBudget) {
	w.reserve = 0
	if !w.relocated() {
		return
	}
	w.reserve = turnWireBaseReserve + turnWireStampReserve*(len(w.stamps)+1)
	b.SafetyMargin += w.reserve
}

// release returns the run to today's layout for good and removes the reserve
// from the budget. It reports whether the run was relocated.
func (w *turnWire) release(b *RequestBudget) bool {
	if !w.relocated() {
		return false
	}
	w.mode, w.released = wireOff, true
	b.SafetyMargin -= w.reserve
	w.reserve = 0
	return true
}

// validate checks the composed request against the budget without the reserve,
// which compose has now used.
func (w *turnWire) validate(b *RequestBudget, messages []openai.ChatCompletionMessage, tools []openai.Tool, cache *tokenCountCache) ([]RequestTokenUsage, error) {
	unreserved := *b
	unreserved.SafetyMargin -= w.reserve
	return unreserved.validate(messages, tools, cache)
}

// compose returns the messages to send. It never modifies the input. anchor is
// the index of the current user message.
func (w *turnWire) compose(messages []openai.ChatCompletionMessage, systemPrompt string, anchor int, now time.Time) []openai.ChatCompletionMessage {
	if !w.relocated() || len(messages) == 0 || messages[0].Role != openai.ChatMessageRoleSystem || messages[0].Content != systemPrompt {
		return messages
	}
	stable, turn, split := llm.SplitTurnContext(systemPrompt)
	if !split {
		return messages // The fallback prompt carries its own time line.
	}
	current := now.Format(time.RFC3339)
	if strings.TrimSpace(stable) == "" || anchor <= 0 || anchor >= len(messages) || messages[anchor].Role != openai.ChatMessageRoleUser {
		// Nothing to relocate before: the whole prompt stays message 0.
		out := append([]openai.ChatCompletionMessage(nil), messages...)
		out[0].Content = appendTurnSection(systemPrompt, current)
		return out
	}
	tail := len(messages) - 1
	if tail == anchor || w.turnNow == "" {
		w.turnNow = current
	}

	at := turnBlockPosition(messages, anchor)
	out := make([]openai.ChatCompletionMessage, 0, len(messages)+1)
	out = append(out, messages[:at]...)
	out = append(out, openai.ChatCompletionMessage{Role: openai.ChatMessageRoleSystem, Content: appendTurnSection(turn, w.turnNow)})
	out = append(out, messages[at:]...)
	out[0].Content = stable
	w.stamp(out[anchor+2:], current)
	return out
}

// stamp gives the newest loop message the current time and every earlier one the
// time it was first sent with, so that each request extends the previous one.
func (w *turnWire) stamp(loop []openai.ChatCompletionMessage, current string) {
	kept := make(map[string]string, len(w.stamps)+1)
	seen := make(map[[sha256.Size]byte]int, len(loop))
	for i := range loop {
		message := loop[i]
		digest := turnMessageDigest(message)
		seen[digest]++
		key := string(digest[:]) + strconv.Itoa(seen[digest])
		at, ok := w.stamps[key]
		if !ok {
			// Assistant messages are the model's own words and stay as they are.
			if i != len(loop)-1 || message.Role == openai.ChatMessageRoleAssistant {
				continue
			}
			at = current
		}
		kept[key] = at
		loop[i] = appendRuntimeClock(message, at)
	}
	w.stamps = kept
}

// turnBlockPosition is the anchor, or the position of a conversation recall that
// belongs to it: the recall is rebuilt for every turn and must follow the turn
// context, not precede it.
func turnBlockPosition(messages []openai.ChatCompletionMessage, anchor int) int {
	position := anchor
	for i := anchor - 1; i > 0; i-- {
		recall := messages[i].Role == openai.ChatMessageRoleSystem && strings.HasPrefix(messages[i].Content, conversationRecallHeader)
		if recall {
			position = i
		} else if !isToolSummarySystem(messages[i]) {
			break
		}
	}
	return position
}

// appendTurnSection ends text with the "# NOW" section.
func appendTurnSection(text, now string) string {
	if !strings.HasSuffix(text, "\n") {
		text += "\n"
	}
	return text + "\n" + turnNowHeading + "\n" + now
}

func appendRuntimeClock(message openai.ChatCompletionMessage, at string) openai.ChatCompletionMessage {
	line := runtimeClockPrefix + at + "]"
	switch {
	case len(message.MultiContent) > 0:
		parts := append([]openai.ChatMessagePart(nil), message.MultiContent...)
		message.MultiContent = append(parts, openai.ChatMessagePart{Type: openai.ChatMessagePartTypeText, Text: line})
	case message.Content == "":
		message.Content = line
	default:
		message.Content += "\n\n" + line
	}
	return message
}

func turnMessageDigest(message openai.ChatCompletionMessage) [sha256.Size]byte {
	data, _ := json.Marshal(struct {
		Role, ToolCallID, Content string
		Parts                     []openai.ChatMessagePart
	}{message.Role, message.ToolCallID, message.Content, message.MultiContent})
	return sha256.Sum256(data)
}

// fits reports whether a relocated request with this system prompt can be
// brought within the budget by the history reductions that run after the build.
// It runs them on a copy, so a run that cannot fit returns to today's layout
// before anything has changed.
func (w *turnWire) fits(budget *RequestBudget, messages []openai.ChatCompletionMessage, anchor int, systemPrompt string, tools []openai.Tool, cache *tokenCountCache, compact bool, keepFull int, keepReasoning bool) bool {
	probe := make([]openai.ChatCompletionMessage, 0, len(messages)+1)
	probe = append(probe, openai.ChatCompletionMessage{Role: openai.ChatMessageRoleSystem, Content: systemPrompt})
	probe = append(probe, messages...)
	if anchor >= 0 {
		anchor++
	}
	// Loop reasoning goes before any history, so only the newest has to fit.
	if !keepReasoning {
		probe = sanitizeReasoningForContinuationRequired(probe, true)
	}
	if _, err := budget.validate(probe, tools, cache); err == nil {
		return true
	}
	reduced := reduceHistoryUnderPressure(budget, probe, anchor, systemPrompt, tools, cache, compact, keepFull)
	_, _, _, err := budget.trimHistoryWithTaskAnchor(reduced.Messages, tools, false, slog.New(slog.DiscardHandler), cache, "", reduced.AnchorIndex)
	return err == nil
}

// mustRelease reports that the relocated layout cannot carry this request: the
// prompt does not fit, or what history reduction can leave of the request does
// not fit beside it and the reserve.
func (w *turnWire) mustRelease(prompt turnPrompt, buildErr error, budget *RequestBudget, messages []openai.ChatCompletionMessage, anchor int, tools []openai.Tool, cache *tokenCountCache, compact bool, keepFull int, preserveReasoning bool) bool {
	if !w.relocated() {
		return false
	}
	if buildErr != nil {
		return IsContextBudgetExceeded(buildErr)
	}
	return prompt.BudgetExceeded != nil ||
		!w.fits(budget, messages, anchor, prompt.Text, tools, cache, compact, keepFull, preserveReasoning)
}
