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

func TestStreamTextBoundaries(t *testing.T) {
	const lead = "İch teste 🐙. "
	test := func(input, want string) {
		t.Helper()
		for n := 0; n <= len(input); n++ {
			parts := []string{input[:n], input[n:]}
			if n == 0 {
				parts = nil
				for i := 0; i < len(input); i++ {
					parts = append(parts, input[i:i+1])
				}
			}
			var f streamTextFilter
			var out strings.Builder
			for _, part := range parts {
				got := f.push(part)
				if !utf8.ValidString(got) {
					t.Fatalf("invalid UTF-8 at %d: %q", n, got)
				}
				out.WriteString(got)
			}
			out.WriteString(f.finish())
			if out.String() != want {
				t.Fatalf("filter(%q) at %d = %q, want %q", input, n, out.String(), want)
			}
		}
	}
	for _, tag := range streamedToolCallTextPrefixes() {
		test(lead+strings.ToUpper(tag)+"hidden<tool_call", lead)
	}
	test(lead+"<action>hidden minimax:tool_call", lead)
	test(lead+"<done/>OK<done/>", lead+"OK")
	test(lead+"<done/>minimax:tool_call", lead)
	for _, text := range []string{"<tag> [test] minimax", "a < b", "m", "Köln 🐙", `{"ok":true}`, "```json\n{\"number\":2}\n```"} {
		test(lead+text, lead+text)
	}
	for _, call := range []string{`{"action":"read","params":{}}`, `{"name":"read","arguments":{}}`, "```json\n{\"tool\":\"read\",\"parameters\":{}}\n```"} {
		test(lead+call, lead)
		test(call, "")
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
