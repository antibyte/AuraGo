package conformance

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sync"

	"aurago/internal/wasbas/interp"
)

// scriptAnswer is one entry of a NAME.ai.json sidecar (K13): text answers a
// complete, transcribe or describe job, vector an embed job, error fails the job.
type scriptAnswer struct {
	Text      *string    `json:"text"`
	Vector    *[]float64 `json:"vector"`
	Error     *string    `json:"error"`
	Restarted bool       `json:"restarted"`
}

type scriptFile struct {
	Answers []scriptAnswer `json:"answers"`
}

// scriptAI is the scripted engine: it answers jobs from the sidecar in start order.
type scriptAI struct {
	mu      sync.Mutex
	answers []scriptAnswer
	next    int
}

// NewScriptAI parses a NAME.ai.json sidecar into the scripted provider. With a
// sidecar, all three models (needle3, whistle, mirage) count as available.
// Unknown fields are refused.
func NewScriptAI(data []byte) (interp.AI, error) {
	var f scriptFile
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&f); err != nil {
		return nil, fmt.Errorf("ai script: %w", err)
	}
	if f.Answers == nil {
		return nil, errors.New("ai script: missing answers")
	}
	for i, a := range f.Answers {
		n := 0
		for _, set := range []bool{a.Text != nil, a.Vector != nil, a.Error != nil} {
			if set {
				n++
			}
		}
		if n != 1 {
			return nil, fmt.Errorf("ai script: answer %d must have exactly one of text, vector, error", i)
		}
	}
	return &scriptAI{answers: f.Answers}, nil
}

func (s *scriptAI) Available(model string) bool {
	return model == "needle3" || model == "whistle" || model == "mirage"
}

func (s *scriptAI) Close() {}

// take returns the next answer, or nil when the list is exhausted.
func (s *scriptAI) take() *scriptAnswer {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.next >= len(s.answers) {
		return nil
	}
	a := &s.answers[s.next]
	s.next++
	return a
}

// fail is the state-3 error of a scripted error answer.
func (a *scriptAnswer) fail() error {
	if a.Restarted {
		return &interp.AIError{Code: 93, Detail: "engine restarted"}
	}
	return &interp.AIError{Code: 93, Detail: *a.Error}
}

func (s *scriptAI) Complete(_ context.Context, _, _, _ string) (string, error) {
	return s.text()
}

func (s *scriptAI) Transcribe(_ context.Context, _ []float32, _, _ string) (string, error) {
	return s.text()
}

func (s *scriptAI) Describe(_ context.Context, _ []byte, _, _ int, _, _ string) (string, error) {
	return s.text()
}

// text takes the next answer for a job that wants a text.
func (s *scriptAI) text() (string, error) {
	a := s.take()
	switch {
	case a == nil || (a.Text == nil && a.Error == nil):
		return "", &interp.AIError{Code: 93, Detail: "script"}
	case a.Error != nil:
		return "", a.fail()
	}
	return *a.Text, nil
}

func (s *scriptAI) Embed(_ context.Context, _ string) ([]float32, error) {
	a := s.take()
	switch {
	case a == nil || (a.Vector == nil && a.Error == nil):
		return nil, &interp.AIError{Code: 93, Detail: "script"}
	case a.Error != nil:
		return nil, a.fail()
	}
	v := make([]float32, len(*a.Vector))
	for i, x := range *a.Vector {
		v[i] = float32(x)
	}
	return v, nil
}
