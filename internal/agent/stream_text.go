package agent

import (
	"encoding/json"
	"log/slog"
	"strings"
	"time"
	"unicode/utf8"
)

// The model parser and the chat stream share the raw response buffer. The
// cursor only advances past text we can safely forward, even for long objects.
type streamTextFilter struct {
	raw        strings.Builder
	sent       int
	object     streamJSONObject
	suppressed bool
}

func (f *streamTextFilter) push(delta string) string {
	f.raw.WriteString(delta)
	if f.suppressed {
		return ""
	}
	text := f.raw.String()[f.sent:]
	// A pending JSON object may be large. Only recheck the overlap needed
	// for a markup prefix straddling this delta.
	start := max(0, len(text)-len(delta)-len("minimax:tool_call"))
	if i, ok := shouldSuppressStreamedToolCallText(text[start:]); ok {
		text, f.suppressed = text[:start+i], true
	} else {
		text, _ = utf8SafePrefixSplit(text, streamSafeLength(text))
	}
	n, hide := f.object.boundary(text)
	f.sent += n
	f.suppressed = f.suppressed || hide
	return strings.ReplaceAll(text[:n], "<done/>", "")
}

func (f *streamTextFilter) finish() string {
	remaining := f.raw.String()[f.sent:]
	f.sent = f.raw.Len()
	if f.suppressed || (f.object.depth > 0 && shouldHoldPotentialStreamedToolCallJSON(remaining)) {
		return ""
	}
	return strings.ReplaceAll(remaining, "<done/>", "")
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

// Offsets are relative to the start of the pending object (including its
// optional Markdown fence). Scan each byte once, even for one-byte deltas.
type streamJSONObject struct {
	open, scanned, depth int
	quoted, escaped      bool
}

func (j *streamJSONObject) boundary(text string) (int, bool) {
	for pos := 0; pos < len(text); {
		if j.depth == 0 {
			next := strings.IndexAny(text[pos:], "{\x60")
			if next < 0 {
				break
			}
			pos += next
			s := text[pos:]
			open := 0
			if s[0] == '`' {
				open = streamFenceObject(s)
				if open < 0 {
					pos++
					continue
				}
				if open == len(s) {
					return pos, false
				}
			}
			body := strings.TrimLeft(s[open+1:], " \r\n\t")
			if body == "" {
				return pos, false
			}
			if body[0] != '"' {
				pos += open + 1
				continue
			}
			j.open, j.scanned, j.depth = open, open+1, 1
		}
		s := text[pos:]
		for j.scanned < len(s) && j.depth > 0 {
			c := s[j.scanned]
			j.scanned++
			switch {
			case j.escaped:
				j.escaped = false
			case j.quoted && c == '\\':
				j.escaped = true
			case c == '"':
				j.quoted = !j.quoted
			case !j.quoted && c == '{':
				j.depth++
			case !j.quoted && c == '}':
				j.depth--
			}
		}
		if j.depth > 0 {
			return pos, false
		}
		if streamObjectIsToolCall(s[j.open:j.scanned]) {
			return pos, true
		}
		pos += j.scanned
	}
	return len(text), false
}

// Return the brace offset, len(s) for an undecided prefix, or -1 for prose.
func streamFenceObject(s string) int {
	if s == "`" || s == "``" {
		return len(s)
	}
	if !strings.HasPrefix(s, "```") {
		return -1
	}
	end := strings.IndexAny(s, "\r\n")
	if end < 0 {
		if isStreamedJSONFencePrefix(strings.ToLower(s)) {
			return len(s)
		}
		return -1
	}
	lang := strings.TrimSpace(s[3:end])
	if lang != "" && !strings.EqualFold(lang, "json") && !strings.EqualFold(lang, "jsonc") {
		return -1
	}
	body := strings.TrimLeft(s[end:], " \r\n\t")
	if body == "" || body[0] == '{' {
		return len(s) - len(body)
	}
	return -1
}

// Classify fields in the same object. A word in a value or a key in
// another example is not evidence that the object is a tool call.
func streamObjectIsToolCall(raw string) bool {
	var obj map[string]any
	if err := json.Unmarshal([]byte(raw), &obj); err != nil {
		// Keep the conservative filter for malformed provider output.
		return shouldSuppressStreamedToolCallJSON(raw)
	}
	return streamToolFields(obj)
}

func streamToolFields(obj map[string]any) bool {
	var tools, args int
	var name, arguments bool
	for k, value := range obj {
		switch strings.ToLower(k) {
		case "tool_calls":
			if calls, ok := value.([]any); ok && len(calls) != 0 {
				return true
			}
		case "function", "tool_call":
			if inner, ok := value.(map[string]any); ok && streamToolFields(inner) {
				return true
			}
			if strings.EqualFold(k, "tool_call") {
				tools++
			}
		case "tool", "action", "tool_name", "tool_call_path":
			tools++
		case "parameters", "params", "operation", "command":
			args++
		case "name":
			_, name = value.(string)
		case "arguments":
			args++
			// The parser accepts an object or JSON encoded as a string.
			switch value.(type) {
			case map[string]any, string:
				arguments = true
			}
		}
	}
	return (name && arguments) || (tools > 0 && args > 0) || tools >= 2 || args >= 3
}

// Only the streaming call uses this wrapper. All other broker capabilities
// remain available to tool dispatch, transport selection and confirmations.
type firstTextBroker struct {
	FeedbackBroker
	logger      *slog.Logger
	start, sent time.Time
	reported    bool
	pending     *strings.Builder
	finish      string
}

func (b *firstTextBroker) SendLLMStreamDelta(content, toolName, toolID string, index int, finish string) {
	if b.pending != nil {
		b.pending.WriteString(content)
		return
	}
	b.FeedbackBroker.SendLLMStreamDelta(content, toolName, toolID, index, finish)
	if !b.reported && strings.TrimSpace(content) != "" {
		b.reported = true
		b.logger.Info("[TurnPrep] First response text",
			"pre_send_ms", b.sent.Sub(b.start).Milliseconds(),
			"first_text_ms", time.Since(b.start).Milliseconds())
	}
}

func (b *firstTextBroker) SendLLMStreamDone(reason string) {
	if b.pending != nil {
		b.finish = reason
		return
	}
	b.FeedbackBroker.SendLLMStreamDone(reason)
}

func (b *firstTextBroker) publishCheckedText(text string) {
	b.pending = nil
	if text != "" {
		b.SendLLMStreamDelta(text, "", "", 0, "")
	}
	b.SendLLMStreamDone(b.finish)
}
