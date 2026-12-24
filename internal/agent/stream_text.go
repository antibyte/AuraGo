package agent

import (
	"log/slog"
	"strings"
	"time"
	"unicode/utf8"
)

// Keep only undecided input. The assembler always receives the raw provider
// response, including markers and text that must never reach the chat stream.
type streamTextFilter struct {
	pending    string
	suppressed bool
}

func (f *streamTextFilter) push(delta string) string {
	if f.suppressed {
		return ""
	}
	text := strings.ReplaceAll(f.pending+delta, "<done/>", "")
	f.pending = ""
	if i, ok := shouldSuppressStreamedToolCallText(text); ok {
		text, f.suppressed = text[:i], true
	}
	if i, hide := streamJSONBoundary(text); i < len(text) {
		if hide {
			f.suppressed = true
		}
		if !f.suppressed {
			f.pending = text[i:]
		}
		return text[:i]
	}
	if f.suppressed {
		return text
	}
	safe, pending := utf8SafePrefixSplit(text, streamSafeLength(text))
	f.pending = pending
	return safe
}

func (f *streamTextFilter) finish() string {
	remaining := f.pending
	f.pending = ""
	return remaining
}

// Match partial tags only at the end. This also handles a marker immediately
// following ordinary text in the same delta.
func streamSafeLength(text string) int {
	tail := utf8SafeSuffix(text, len("minimax:tool_call"))
	for i, r := range tail {
		s := tail[i:]
		if r == utf8.RuneError && !utf8.FullRuneInString(s) {
			return len(text) - len(s)
		}
		if r != '<' && r != '[' && r != 'm' && r != 'M' {
			continue
		}
		if strings.HasPrefix("<done/>", s) {
			return len(text) - len(s)
		}
		for _, prefix := range streamedToolCallTextPrefixes() {
			if len(s) < len(prefix) && strings.EqualFold(s, prefix[:len(s)]) {
				return len(text) - len(s)
			}
		}
	}
	return len(text)
}

// A bare opening brace, partial key or split Markdown fence can become a
// tool call on the next delta. Keep the existing 512-byte classification
// window, including when a wrapper starts after prose.
func streamJSONBoundary(text string) (int, bool) {
	const window = 512
	// A provider can deliver an entire long tool payload in one delta.
	// The hold limit only bounds data retained across calls.
	if len(text) > window && shouldSuppressStreamedToolCallJSON(text) {
		return 0, true
	}
	for i := 0; i < len(text); {
		next := strings.IndexAny(text[i:], "{\x60")
		if next < 0 {
			break
		}
		i += next
		s := text[i:]
		if s[0] == '`' && !strings.HasPrefix(s, "```") {
			if s == "`" || s == "``" {
				return i, false
			}
			i++
			continue
		}
		if shouldSuppressStreamedToolCallJSON(s[:min(len(s), window)]) {
			return i, true
		}
		if len(s) < window {
			if shouldHoldPotentialStreamedToolCallJSON(s) {
				return i, false
			}
			if s[0] == '{' {
				body := strings.TrimLeft(s[1:], " \r\n\t")
				if body == "" || (body[0] == '"' && !strings.Contains(body[1:], `"`)) {
					return i, false
				}
			}
		}
		i++
	}
	return len(text), false
}

// Only the streaming call uses this wrapper. All other broker capabilities
// remain available to tool dispatch, transport selection and confirmations.
type firstTextBroker struct {
	FeedbackBroker
	logger      *slog.Logger
	start, sent time.Time
	reported    bool
}

func (b *firstTextBroker) SendLLMStreamDelta(content, toolName, toolID string, index int, finish string) {
	b.FeedbackBroker.SendLLMStreamDelta(content, toolName, toolID, index, finish)
	if !b.reported && strings.TrimSpace(content) != "" {
		b.reported = true
		b.logger.Info("[TurnPrep] First response text",
			"pre_send_ms", b.sent.Sub(b.start).Milliseconds(),
			"first_text_ms", time.Since(b.start).Milliseconds())
	}
}
