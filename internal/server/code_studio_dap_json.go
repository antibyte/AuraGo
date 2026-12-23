package server

import (
	"encoding/json"
	"strings"
)

// The bridge looks at a few members of a debug message and leaves every other byte as it was.
// All functions here need valid JSON (json.Valid) and work on offsets.

// codeStudioJSONSpan is a value in a message.
type codeStudioJSONSpan struct{ from, to int }

func (s codeStudioJSONSpan) of(msg []byte) []byte { return msg[s.from:s.to] }

func codeStudioJSONSpace(msg []byte, i int) int {
	for i < len(msg) && (msg[i] == ' ' || msg[i] == '\t' || msg[i] == '\n' || msg[i] == '\r') {
		i++
	}
	return i
}

// codeStudioJSONStringEnd returns the offset after the string literal that starts at i.
func codeStudioJSONStringEnd(msg []byte, i int) int {
	for i++; msg[i] != '"'; i++ {
		if msg[i] == '\\' {
			i++
		}
	}
	return i + 1
}

// codeStudioJSONValueEnd returns the offset after the value that starts at i.
func codeStudioJSONValueEnd(msg []byte, i int) int {
	depth := 0
	for i < len(msg) {
		switch msg[i] {
		case '"':
			i = codeStudioJSONStringEnd(msg, i)
			if depth == 0 {
				return i
			}
			continue
		case '{', '[':
			depth++
		case '}', ']':
			if depth <= 1 {
				return i + depth // behind the value itself, or before the end of what contains it
			}
			depth--
		case ',', ' ', '\t', '\n', '\r':
			if depth == 0 {
				return i
			}
		}
		i++
	}
	return i
}

// codeStudioJSONString decodes a string literal.
func codeStudioJSONString(literal []byte) string {
	var value string
	_ = json.Unmarshal(literal, &value)
	return value
}

// codeStudioJSONFields finds members of the object that starts at from. ok is false if a name
// appears twice or in another spelling: Delve ignores the case of names and all adapters take
// the last of two equal ones, so what was checked would not be what the adapter reads.
func codeStudioJSONFields(msg []byte, from int, names ...string) (fields map[string]codeStudioJSONSpan, ok bool) {
	fields = map[string]codeStudioJSONSpan{}
	i := codeStudioJSONSpace(msg, from)
	if i >= len(msg) || msg[i] != '{' {
		return fields, false
	}
	for i = codeStudioJSONSpace(msg, i+1); msg[i] != '}'; {
		end := codeStudioJSONStringEnd(msg, i)
		key := codeStudioJSONString(msg[i:end])
		i = codeStudioJSONSpace(msg, codeStudioJSONSpace(msg, end)+1) // behind the colon
		end = codeStudioJSONValueEnd(msg, i)
		for _, name := range names {
			if !strings.EqualFold(key, name) {
				continue
			}
			if _, twice := fields[name]; twice || key != name {
				return fields, false
			}
			fields[name] = codeStudioJSONSpan{i, end}
		}
		if i = codeStudioJSONSpace(msg, end); msg[i] == ',' {
			i = codeStudioJSONSpace(msg, i+1)
		}
	}
	return fields, true
}

// codeStudioDAPMessage is a DAP message of either side.
type codeStudioDAPMessage struct {
	raw             []byte
	kind            string // request, response or event
	seq, requestSeq int64
	command, event  string
	success         bool
	arguments, body *codeStudioJSONSpan // nil if there are none
}

func parseCodeStudioDAPMessage(raw []byte) (codeStudioDAPMessage, bool) {
	m := codeStudioDAPMessage{raw: raw}
	if !json.Valid(raw) {
		return m, false
	}
	fields, ok := codeStudioJSONFields(raw, 0, "seq", "request_seq", "type", "command", "event", "success", "arguments", "body")
	if !ok {
		return m, false
	}
	for name, into := range map[string]any{"seq": &m.seq, "request_seq": &m.requestSeq, "type": &m.kind, "command": &m.command, "event": &m.event, "success": &m.success} {
		if span, given := fields[name]; given && json.Unmarshal(span.of(raw), into) != nil {
			return m, false
		}
	}
	if span, given := fields["arguments"]; given {
		m.arguments = &span
	}
	if span, given := fields["body"]; given {
		m.body = &span
	}
	return m, m.kind == "request" || m.kind == "response" || m.kind == "event"
}

// text returns a string member of arguments or body, "" if there is none.
func (m codeStudioDAPMessage) text(object *codeStudioJSONSpan, name string) string {
	if object == nil {
		return ""
	}
	fields, _ := codeStudioJSONFields(m.raw, object.from, name)
	if span, given := fields[name]; given && m.raw[span.from] == '"' {
		return codeStudioJSONString(span.of(m.raw))
	}
	return ""
}
