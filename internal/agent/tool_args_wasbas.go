package agent

import (
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"strings"

	"aurago/internal/tools"
)

// decodeWasBasArgs reads a wasbas call from native params first and falls back to the generic ToolCall fields of
// text-mode calls. code, path, query, limit, operation and timeout_ms are ToolCall fields of the same type. stdin,
// keys, max_steps, seed, frames and key_events are not, and come from Params only (Part 0 P2-25, P3 section 10).
// Code that is only whitespace counts as none, so that path is used.
func decodeWasBasArgs(tc ToolCall) tools.WasBasRequest {
	code := firstNonEmptyToolString(toolArgString(tc.Params, "code"), tc.Code)
	if strings.TrimSpace(code) == "" {
		code = ""
	}
	return tools.WasBasRequest{
		Operation: toolCallSnapshotOperation(tc), // the precedence of the action policy, so that both see the same operation
		Code:      code,
		Path:      strings.TrimSpace(firstNonEmptyToolString(toolArgString(tc.Params, "path"), tc.Path)),
		Stdin:     wasbasStdinLines(tc.Params["stdin"]),
		Keys:      wasbasKeyQueue(tc.Params["keys"]),
		MaxSteps:  toolArgInt64(tc.Params, "max_steps"),
		TimeoutMs: firstNonEmptyInt(toolArgInt(tc.Params, 0, "timeout_ms"), tc.TimeoutMs),
		Seed:      toolArgInt64(tc.Params, "seed"),
		Query:     strings.TrimSpace(firstNonEmptyToolString(toolArgString(tc.Params, "query"), tc.Query)),
		Limit:     firstNonEmptyInt(toolArgInt(tc.Params, 0, "limit"), tc.Limit),
		Frames:    toolArgInt(tc.Params, 0, "frames"),
		KeyEvents: wasbasKeyEvents(tc.Params["key_events"]),
	}
}

// wasbasKeyEvents reads key_events: an array of {frame, key, hold} objects, one such object, or either as one JSON
// string. An item that is not an object, or anything else that is not such a value, becomes an event without a key.
// A frame or hold that is not a whole number of 0 or more becomes -1. The tool then refuses the call with bad_key
// instead of running a different script.
func wasbasKeyEvents(raw interface{}) []tools.WasBasKeyEvent {
	switch v := raw.(type) {
	case nil:
		return nil
	case string:
		if strings.TrimSpace(v) == "" {
			return nil
		}
		var parsed interface{}
		if json.Unmarshal([]byte(v), &parsed) != nil {
			return []tools.WasBasKeyEvent{{}}
		}
		if _, nested := parsed.(string); nested {
			return []tools.WasBasKeyEvent{{}}
		}
		return wasbasKeyEvents(parsed)
	case map[string]interface{}:
		return wasbasKeyEvents([]interface{}{v})
	case []interface{}:
		events := make([]tools.WasBasKeyEvent, 0, len(v))
		for _, item := range v {
			m, ok := item.(map[string]interface{})
			if !ok {
				events = append(events, tools.WasBasKeyEvent{})
				continue
			}
			events = append(events, tools.WasBasKeyEvent{Frame: wasbasEventInt(m, "frame"), Key: toolArgString(m, "key"), Hold: wasbasEventInt(m, "hold")})
		}
		return events
	}
	return []tools.WasBasKeyEvent{{}}
}

// wasbasEventInt reads an integer field of a key event. It returns 0 when the field is missing or null, -1 when it is
// not a whole number of 0 or more, else the value.
func wasbasEventInt(m map[string]interface{}, key string) int {
	raw, ok := m[key]
	if !ok || raw == nil {
		return 0
	}
	switch v := raw.(type) {
	case float64:
		if v == math.Trunc(v) && v >= 0 && v <= math.MaxInt32 {
			return int(v)
		}
	case string:
		if n, err := strconv.Atoi(strings.TrimSpace(v)); err == nil && n >= 0 {
			return n
		}
	case json.Number:
		if n, err := strconv.Atoi(v.String()); err == nil && n >= 0 {
			return n
		}
	}
	return -1
}

// wasbasStdinLines reads stdin: an array of lines (numbers and booleans become their text) or one string with a
// newline between the lines. A final newline ends the last line and adds no empty one; CRLF counts as one newline.
func wasbasStdinLines(raw interface{}) []string {
	switch v := raw.(type) {
	case string:
		if v == "" {
			return nil
		}
		return strings.Split(strings.TrimSuffix(strings.ReplaceAll(v, "\r\n", "\n"), "\n"), "\n")
	case []interface{}:
		lines := make([]string, 0, len(v))
		for _, item := range v {
			lines = append(lines, wasbasScalarText(item))
		}
		return lines
	case []string:
		return append([]string(nil), v...)
	}
	return nil
}

// wasbasKeyQueue reads keys: one string whose characters are the key presses in order (Part 0 P2-4), or an array whose
// items are joined.
func wasbasKeyQueue(raw interface{}) string {
	switch v := raw.(type) {
	case string:
		return v
	case []interface{}:
		var b strings.Builder
		for _, item := range v {
			b.WriteString(wasbasScalarText(item))
		}
		return b.String()
	}
	return ""
}

// wasbasScalarText is the text of a JSON scalar as a person would type it ("" for null).
func wasbasScalarText(raw interface{}) string {
	switch v := raw.(type) {
	case nil:
		return ""
	case string:
		return v
	case float64:
		return strconv.FormatFloat(v, 'f', -1, 64)
	case bool:
		return strconv.FormatBool(v)
	}
	return fmt.Sprint(raw)
}
