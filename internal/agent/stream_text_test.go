package agent

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

func TestStreamTextImmediate(t *testing.T) {
	var filter streamTextFilter
	if got := filter.push("Das "); got != "Das " {
		t.Fatalf("first unambiguous chunk delayed: %q", got)
	}
	if got := filter.push("ist gut.<to"); got != "ist gut." {
		t.Fatalf("safe text next to tag: %q", got)
	}
	if got := filter.push("ol_call>private"); got != "" || filter.finish() != "" {
		t.Fatal("leaked tool text")
	}
}

func checkStreamText(t *testing.T, input, want string) {
	t.Helper()
	// Try byte-sized deltas and every possible two-chunk split.
	for split := 0; split <= len(input); split++ {
		var f streamTextFilter
		var out strings.Builder
		emit := func(delta string) {
			got := f.push(delta)
			out.WriteString(got)
			if !utf8.ValidString(got) || !strings.HasPrefix(want, out.String()) {
				t.Fatalf("split %d exposed unexpected text %q", split, got)
			}
		}
		if split == 0 {
			for i := 0; i < len(input); i++ {
				emit(input[i : i+1])
			}
		} else {
			emit(input[:split])
			emit(input[split:])
		}
		out.WriteString(f.finish())
		if out.String() != want {
			t.Fatalf("filter(%q) at %d = %q, want %q", input, split, out.String(), want)
		}
		if f.raw.String() != input {
			t.Fatalf("split %d changed the raw provider response", split)
		}
	}
}

func TestStreamTextBoundaries(t *testing.T) {
	const lead = "İch teste 🐙. "
	for _, tag := range streamedToolCallTextPrefixes() {
		checkStreamText(t, lead+strings.ToUpper(tag)+"hidden<tool_call", lead)
	}
	checkStreamText(t, lead+"<action>hidden minimax:tool_call", lead)
	checkStreamText(t, lead+"<done/>OK<done/>", lead+"OK")
	checkStreamText(t, lead+"<done/>minimax:tool_call", lead)
	for _, text := range []string{"<tag> [test] minimax", "a < b", "m", "Köln 🐙", `{"ok":true}`, "```json\n{\"number\":2}\n```"} {
		checkStreamText(t, lead+text, lead+text)
	}
	for _, call := range []string{`{"action":"read","params":{}}`, `{"name":"read","arguments":{}}`, "```json\n{\"tool\":\"read\",\"parameters\":{}}\n```"} {
		checkStreamText(t, lead+call, lead)
		checkStreamText(t, call, "")
	}
}

func TestStreamTextJSONObjects(t *testing.T) {
	const wrapper = `{"id":1,"name":"query_memory","arguments":{"q":"demo"}}`
	const prefix = "Hier ist ein Beispiel. "
	for _, tc := range []struct{ name, input, want string }{
		{"metadata", wrapper, ""},
		{"action", prefix + `{"id":1,"action":"demo","parameters":{"q":"demo"}}`, prefix},
		{"fenced", prefix + "```json\n" + wrapper + "\n```", prefix},
		{"nested", `{"id":"call","function":{"name":"read","arguments":"{}"}}`, ""},
		{"tool calls", `{"id":1,"tool_calls":[{"function":{"name":"read","arguments":"{}"}}]}`, ""},
		{"long metadata", `{"id":"` + strings.Repeat("x", 600) + `","name":"read","arguments":{}}`, ""},
		{"ordinary then call", `{"name":"demo"} ` + wrapper, `{"name":"demo"} `},
		{"unfinished call", prefix + `{"id":1,"name":"read","arguments":{"path":"private`, prefix},
	} {
		t.Run(tc.name, func(t *testing.T) { checkStreamText(t, tc.input, tc.want) })
	}
}

func TestStreamTextKeepsJSONExamplesAndFollowingText(t *testing.T) {
	for _, text := range []string{
		`Links {"name":"demo"}, rechts {"arguments":[]}. Schluss.`,
		`Ein Beispiel: {"name":"demo","arguments":["eins"]}. Danach folgt die Erklärung.`,
		`{"text":"name","kind":"arguments","other":"} \"{"} Ende.`,
		`{"name":"demo","data":{"arguments":[1]}} Ende.`,
		"```json\n{\"name\":\"demo\"}\n```\n\n{\"arguments\":[]} Ende.",
	} {
		checkStreamText(t, text, text)
	}
}

func TestFirstTextBrokerOnlyLogsVisibleTextOnce(t *testing.T) {
	var log bytes.Buffer
	now := time.Now()
	b := &firstTextBroker{FeedbackBroker: NoopBroker{}, logger: slog.New(slog.NewTextHandler(&log, nil)), start: now.Add(-time.Second), sent: now}
	b.SendLLMStreamDelta("  ", "tool", "id", 0, "")
	if log.Len() != 0 {
		t.Fatal("metadata counted as response text")
	}
	for range 2 {
		b.SendLLMStreamDelta("private", "", "", 0, "")
	}
	if strings.Count(log.String(), "first_text_ms=") != 1 || !strings.Contains(log.String(), "pre_send_ms=1000") || strings.Contains(log.String(), "private") {
		t.Fatalf("invalid timing telemetry %q", log.String())
	}
}
