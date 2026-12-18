package interp

import (
	"context"
	"errors"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// AI is the engine behind the wb_ai rows (K13). A nil Options.AI means that no
// engine exists: every job is unavailable. Stage 2 has the scripted provider of
// the conformance package only; Transcribe and Describe join in stage 3.
type AI interface {
	// Available reports whether the named model ("needle3") can run.
	Available(model string) bool
	Complete(ctx context.Context, system, tools, text string) (string, error)
	Embed(ctx context.Context, text string) ([]float32, error)
	// Close is called once when the run ends.
	Close()
}

// AIError is the error of a provider call. Code 92 makes the job unavailable
// (state 4), every other error fails it (state 3).
type AIError struct {
	Code   int
	Detail string
}

func (e *AIError) Error() string { return e.Detail }

const (
	aiMaxJobs    = 64
	aiMaxContext = 4000
	aiMaxReason  = 200
)

// Job states of wb_ai.state (K2).
const (
	aiQueued      = 0
	aiRunning     = 1
	aiDone        = 2
	aiFailed      = 3
	aiUnavailable = 4
	aiCancelled   = 5
)

type aiJob struct {
	state  int32
	text   string   // a complete job's JSON text
	blob   []uint16 // an embed job's Single() blob
	reason string
}

// aiState is the job table of a run. Jobs finish when they start, so queued and
// running are never observed; cancel keeps the K2 rules anyway.
type aiState struct {
	context string
	jobs    map[int32]*aiJob
	next    int32
	scanned bool
	needed  []string
}

func (it *interp) ai() *aiState {
	if it.aiSt == nil {
		it.aiSt = &aiState{jobs: map[int32]*aiJob{}, next: 1}
	}
	return it.aiSt
}

// aiNeeded lists the models the module's imports require: complete or embed
// need needle3.
func (it *interp) aiNeeded() []string {
	s := it.ai()
	if !s.scanned {
		s.scanned = true
		for _, h := range it.m.Hosts {
			if h.Registry == host.IdxAiComplete || h.Registry == host.IdxAiEmbed {
				s.needed = []string{"needle3"}
				break
			}
		}
	}
	return s.needed
}

// aiReady is true only with a provider that has every needed model.
func (it *interp) aiReady() bool {
	p := it.opts.AI
	if p == nil {
		return false
	}
	for _, m := range it.aiNeeded() {
		if !p.Available(m) {
			return false
		}
	}
	return true
}

func boolI32(b bool) int64 {
	if b {
		return -1
	}
	return 0
}

// aiCall performs one AI row 336-347 and reports false for any other import.
// The AI rows never enter the command log.
func (it *interp) aiCall(h *ir.HostImport, args []any) ([]any, bool) {
	if h.Registry < host.IdxAiReadyWait || h.Registry > host.IdxAiFree {
		return nil, false
	}
	s := it.ai()
	switch h.Registry {
	case host.IdxAiReadyWait, host.IdxAiReady:
		return []any{boolI32(it.aiReady())}, true
	case host.IdxAiProgress:
		if len(it.aiNeeded()) == 0 || it.aiReady() {
			return []any{float64(1)}, true
		}
		return []any{float64(0)}, true
	case host.IdxAiContext:
		u := argU16(args, 0)
		if len(u) > aiMaxContext {
			return resI32(5), true
		}
		s.context = host.UTF8(u)
		return resI32(0), true
	case host.IdxAiComplete:
		return it.aiStart(args, false), true
	case host.IdxAiEmbed:
		return it.aiStart(args, true), true
	case host.IdxAiWait, host.IdxAiCancel, host.IdxAiFree:
		j := s.jobs[argI32(args, 0)]
		switch {
		case h.Registry == host.IdxAiFree:
			delete(s.jobs, argI32(args, 0))
		case h.Registry == host.IdxAiCancel && j != nil && j.state <= aiRunning:
			j.state = aiCancelled
		}
		return nil, true
	case host.IdxAiState:
		if j := s.jobs[argI32(args, 0)]; j != nil {
			return resI32(j.state), true
		}
		return resI32(-1), true
	case host.IdxAiResult:
		j := s.jobs[argI32(args, 0)]
		switch {
		case j == nil || j.state != aiDone:
			return []any{it.newStr(nil)}, true
		case j.blob != nil:
			return []any{it.newStr(j.blob)}, true
		}
		return []any{it.newStr(host.UTF16(j.text))}, true
	case host.IdxAiError:
		if j := s.jobs[argI32(args, 0)]; j != nil {
			return []any{it.newStr(host.UTF16(j.reason))}, true
		}
		return []any{it.newStr(nil)}, true
	}
	return nil, false
}

// aiStart starts a complete job (args: text, tools, stmt) or an embed job
// (args: text, stmt) and runs it to the end. It returns the id, or raises error 7
// at the statement when 64 jobs are live.
func (it *interp) aiStart(args []any, embed bool) []any {
	s := it.ai()
	if len(s.jobs) >= aiMaxJobs {
		return it.stmtValue(0, 7, args)
	}
	id := s.next
	s.next++
	j := &aiJob{}
	s.jobs[id] = j
	text := argStr(args, 0)
	if !it.aiReady() {
		j.state, j.reason = aiUnavailable, "missing"
		return resI32(id)
	}
	var err error
	if embed {
		var v []float32
		if v, err = it.opts.AI.Embed(it.ctx, text); err == nil {
			j.blob = host.SamplesBlob(v)
		}
	} else {
		j.text, err = it.opts.AI.Complete(it.ctx, s.context, argStr(args, 1), text)
	}
	if err == nil {
		j.state = aiDone
		return resI32(id)
	}
	j.state, j.text, j.blob = aiFailed, "", nil
	var ae *AIError
	if errors.As(err, &ae) && ae.Code == 92 {
		j.state = aiUnavailable
	}
	j.reason = err.Error()
	j.reason = cutRunes(j.reason, aiMaxReason)
	return resI32(id)
}

// cutRunes shortens s to at most n code points (the JS host cuts the same way).
func cutRunes(s string, n int) string {
	if len(s) <= n {
		return s
	}
	count := 0
	for i := range s {
		if count == n {
			return s[:i]
		}
		count++
	}
	return s
}
