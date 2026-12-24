package server

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// Only done carries a compiler-checked draft. Deltas are replaceable display
// text and never participate in validation, persistence or a correction prompt.
type wasbasGenerationEvent struct {
	Type  string       `json:"type"`
	Path  string       `json:"path,omitempty"`
	Text  string       `json:"text,omitempty"`
	Error string       `json:"error,omitempty"`
	Draft *wasbasDraft `json:"draft,omitempty"`
}

type wasbasGenerationStream struct {
	w         http.ResponseWriter
	cancel    context.CancelFunc
	started   bool
	failed    bool
	bytes     int
	line      strings.Builder
	batch     strings.Builder
	last      time.Time
	activity  time.Time
	inCode    bool
	thinking  bool
	jsonReply bool
}

func (s *wasbasGenerationStream) send(event wasbasGenerationEvent) {
	if s.failed {
		return
	}
	rc := http.NewResponseController(s.w)
	_ = rc.SetWriteDeadline(time.Now().Add(15 * time.Second))
	defer rc.SetWriteDeadline(time.Time{})
	payload, err := json.Marshal(event)
	if err == nil {
		_, err = fmt.Fprintf(s.w, "data: %s\n\n", payload)
	}
	if err == nil {
		err = rc.Flush()
	}
	if err != nil {
		s.failed = true
		s.cancel()
	}
}

func (s *wasbasGenerationStream) begin(attempt int) {
	if !s.started {
		s.w.Header().Set("Content-Type", "text/event-stream")
		s.w.Header().Set("Cache-Control", "no-store")
		s.w.Header().Set("X-Accel-Buffering", "no")
		s.started = true
	}
	s.bytes = 0
	s.inCode, s.thinking = false, false
	s.jsonReply = false
	s.last = time.Time{}
	s.activity = time.Time{}
	s.line.Reset()
	s.batch.Reset()
	stage := "writing"
	if attempt > 0 {
		stage = "retry"
	}
	s.send(wasbasGenerationEvent{Type: stage})
}

// Keep the editor informed even when the provider is emitting only private
// reasoning or a structured search request. Never send that text to the UI.
func (s *wasbasGenerationStream) progress() {
	if !s.failed && time.Since(s.activity) >= 5*time.Second && time.Since(s.last) >= 5*time.Second {
		s.activity = time.Now()
		s.send(wasbasGenerationEvent{Type: "activity"})
	}
}

var wasbasReasoningTag = regexp.MustCompile(`(?i)</?(?:think|thinking|reasoning)>`)
var wasbasSourceStart = regexp.MustCompile(`(?i)^(?:'|(?:rem|option|import|dim|const|type|class|enum|namespace|sub|function|print|input|screen|cls|guiadd|do|for|if|while|select|public|private|async)\b)`)

// Inspect complete lines so even tags, CRLF and code fences split across
// arbitrary provider chunks are handled before anything reaches the browser.
func (s *wasbasGenerationStream) receive(delta string) {
	s.bytes += len(delta)
	if s.failed || s.jsonReply || s.bytes > wasbasDraftBytes {
		return
	}
	for len(delta) > 0 {
		part, rest, complete := strings.Cut(delta, "\n")
		s.line.WriteString(part)
		if !complete {
			break
		}
		line := strings.TrimSuffix(s.line.String(), "\r")
		s.line.Reset()
		delta = rest
		if tags := wasbasReasoningTag.FindAllString(line, -1); len(tags) > 0 {
			s.thinking = tags[len(tags)-1][1] != '/'
			continue
		}
		if s.thinking || !wasbasSafeSourceText(line) {
			continue
		}
		trimmed := strings.TrimSpace(line)
		if !s.inCode && (strings.HasPrefix(trimmed, "{") || strings.EqualFold(trimmed, "```json")) {
			// A tool response is only shown as validated draft files after the batch succeeds.
			s.jsonReply = true
			return
		}
		if strings.HasPrefix(trimmed, "```") {
			s.inCode = !s.inCode && !strings.EqualFold(trimmed, "```json")
			continue
		}
		if !s.inCode && !wasbasSourceStart.MatchString(trimmed) {
			continue
		}
		s.inCode = true
		s.batch.WriteString(line)
		s.batch.WriteByte('\n')
	}
	if s.batch.Len() > 0 && time.Since(s.last) >= 50*time.Millisecond {
		s.send(wasbasGenerationEvent{Type: "delta", Text: s.batch.String()})
		s.batch.Reset()
		s.last = time.Now()
	}
}
