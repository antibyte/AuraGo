package llm

import (
	"bytes"
	"encoding/json"
	"strings"
)

// The agent sends volatile per-turn context behind the history so that the
// system prompt and the older messages stay byte-identical for provider prompt
// caches. Transports therefore keep every later system message where it is and
// convert it only where the protocol forbids it.

// TurnContextHeading is the first line of the volatile turn context.
const TurnContextHeading = "# TURN CONTEXT"

const (
	systemNoticeLabel          = "[System notice]"
	systemNoticeEndLabel       = "[End of system notice]"
	quotedSystemNoticeLabel    = "[Quoted system notice]"
	quotedSystemNoticeEndLabel = "[Quoted end of system notice]"
)

// SplitTurnContext splits text before the first line that equals
// TurnContextHeading. stable+turn == text when ok is true.
func SplitTurnContext(text string) (stable, turn string, ok bool) {
	for start := 0; start < len(text); {
		end := strings.IndexByte(text[start:], '\n')
		if end < 0 {
			end = len(text) - start
		}
		if strings.TrimSuffix(text[start:start+end], "\r") == TurnContextHeading {
			return text[:start], text[start:], true
		}
		start += end + 1
	}
	return text, "", false
}

// IsTurnContextText reports whether the first line of text is TurnContextHeading.
func IsTurnContextText(text string) bool {
	line, _, _ := strings.Cut(text, "\n")
	return strings.TrimSuffix(line, "\r") == TurnContextHeading
}

// DemotedSystemText marks a system text that has to travel in a user message.
func DemotedSystemText(text string) string {
	return systemNoticeLabel + "\n" + NeutralizeSystemNoticeLabels(text) + "\n" + systemNoticeEndLabel
}

// NeutralizeSystemNoticeLabels quotes notice labels at the start of a line, so
// that untrusted text cannot pose as a system notice.
func NeutralizeSystemNoticeLabels(text string) string {
	if !strings.Contains(text, systemNoticeLabel) && !strings.Contains(text, systemNoticeEndLabel) {
		return text
	}
	var out strings.Builder
	lineStart := true
	for i := 0; i < len(text); {
		if lineStart {
			lineStart = false
			if strings.HasPrefix(text[i:], systemNoticeLabel) {
				out.WriteString(quotedSystemNoticeLabel)
				i += len(systemNoticeLabel)
				continue
			}
			if strings.HasPrefix(text[i:], systemNoticeEndLabel) {
				out.WriteString(quotedSystemNoticeEndLabel)
				i += len(systemNoticeEndLabel)
				continue
			}
		}
		out.WriteByte(text[i])
		lineStart = text[i] == '\n' || text[i] == '\r'
		i++
	}
	return out.String()
}

// DemoteLaterSystemMessages keeps the leading run of system messages and turns
// every later one into a user notice at the same place: merged into the next
// user message, or as its own user message, and never between tool results.
// Notice labels in the other messages are quoted. It reports whether anything
// changed; when a system or user content cannot be converted losslessly, the
// messages are returned untouched. The input is never modified.
func DemoteLaterSystemMessages(messages []map[string]json.RawMessage) ([]map[string]json.RawMessage, bool) {
	roles := make([]string, len(messages))
	for i, message := range messages {
		if json.Unmarshal(message["role"], &roles[i]) != nil {
			return messages, false
		}
	}
	leading := 0
	for leading < len(messages) && roles[leading] == "system" {
		leading++
	}

	out := append(make([]map[string]json.RawMessage, 0, len(messages)+1), messages[:leading]...)
	var pending []string
	changed := false
	flush := func() {
		if len(pending) == 0 {
			return
		}
		out = append(out, map[string]json.RawMessage{
			"role":    json.RawMessage(`"user"`),
			"content": marshalString(strings.Join(pending, "\n\n")),
		})
		pending = nil
	}
	for i := leading; i < len(messages); i++ {
		message := messages[i]
		if roles[i] == "system" {
			text, ok := systemContentText(message["content"])
			if !ok {
				return messages, false
			}
			if strings.TrimSpace(text) != "" {
				pending = append(pending, DemotedSystemText(text))
			}
			changed = true
			continue
		}
		if content, quoted := neutralizeContent(message["content"]); quoted {
			message = withContent(message, content)
			changed = true
		}
		switch roles[i] {
		case "tool":
		case "user":
			if len(pending) > 0 {
				content, ok := prependNotice(message["content"], strings.Join(pending, "\n\n"))
				if !ok {
					return messages, false
				}
				message = withContent(message, content)
				pending = nil
			}
		default:
			flush()
		}
		out = append(out, message)
	}
	flush()
	if !changed {
		return messages, false
	}
	return out, true
}

func marshalString(text string) json.RawMessage {
	raw, _ := json.Marshal(text) // a string always marshals
	return raw
}

func withContent(message map[string]json.RawMessage, content json.RawMessage) map[string]json.RawMessage {
	clone := make(map[string]json.RawMessage, len(message))
	for key, value := range message {
		clone[key] = value
	}
	clone["content"] = content
	return clone
}

// neutralizeContent quotes notice labels in string content and text parts and
// re-encodes only what carries a label.
func neutralizeContent(raw json.RawMessage) (json.RawMessage, bool) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return raw, false
	}
	switch trimmed[0] {
	case '"':
		var text string
		if json.Unmarshal(trimmed, &text) != nil {
			return raw, false
		}
		if quoted := NeutralizeSystemNoticeLabels(text); quoted != text {
			return marshalString(quoted), true
		}
	case '[':
		var parts []json.RawMessage
		if json.Unmarshal(trimmed, &parts) != nil {
			return raw, false
		}
		changed := false
		for i, part := range parts {
			var fields map[string]json.RawMessage
			var text string
			if json.Unmarshal(part, &fields) != nil || json.Unmarshal(fields["text"], &text) != nil {
				continue
			}
			quoted := NeutralizeSystemNoticeLabels(text)
			if quoted == text {
				continue
			}
			fields["text"] = marshalString(quoted)
			encoded, err := json.Marshal(fields)
			if err != nil {
				return raw, false
			}
			parts[i], changed = encoded, true
		}
		if changed {
			if encoded, err := json.Marshal(parts); err == nil {
				return encoded, true
			}
		}
	}
	return raw, false
}

// prependNotice puts the notice in front of a user message content.
func prependNotice(raw json.RawMessage, notice string) (json.RawMessage, bool) {
	trimmed := bytes.TrimSpace(raw)
	switch {
	case len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")):
		return marshalString(notice), true
	case trimmed[0] == '"':
		var text string
		if json.Unmarshal(trimmed, &text) != nil {
			return nil, false
		}
		if text != "" {
			notice += "\n\n" + text
		}
		return marshalString(notice), true
	case trimmed[0] == '[':
		var parts []json.RawMessage
		if json.Unmarshal(trimmed, &parts) != nil {
			return nil, false
		}
		first := json.RawMessage(`{"type":"text","text":` + string(marshalString(notice)) + `}`)
		encoded, err := json.Marshal(append([]json.RawMessage{first}, parts...))
		if err != nil {
			return nil, false
		}
		return encoded, true
	}
	return nil, false
}
