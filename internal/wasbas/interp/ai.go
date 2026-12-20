package interp

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"strings"
	"time"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// AI is the engine behind the wb_ai rows (K13). A nil Options.AI means that no
// engine exists: every job is unavailable. The scripted provider of the
// conformance package is the only implementation. The models are needle3
// (complete, embed), whistle (transcribe) and mirage (describe). The host has
// already parsed and checked the options of a transcribe or describe job: the
// provider gets plain parameters (language "" and keywords "" mean none, options
// are the engine options of a describe job, "{}" or {"sections":[...]}).
type AI interface {
	// Available reports whether the named model ("needle3", "whistle", "mirage") can run.
	Available(model string) bool
	Complete(ctx context.Context, system, tools, text string) (string, error)
	Embed(ctx context.Context, text string) ([]float32, error)
	Transcribe(ctx context.Context, pcm []float32, language, keywords string) (string, error)
	Describe(ctx context.Context, rgb []byte, w, h int, options, language string) (string, error)
	// Close is called once when the run ends.
	Close()
}

// AIReasoner is optional: a provider that also has Reason(model) supplies the
// reason text of a job whose model is unavailable (missing, checksum, failed, no
// engine). An empty answer, or a provider without the method, means "missing".
// Reasons only a browser can give (declined, offline) never come from here.
type AIReasoner interface {
	Reason(model string) string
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

	// aiRunBudget is the default time all provider calls of a run may take together
	// (Options.AIBudget); aiCallLimit is the most one call may take.
	aiRunBudget = 300 * time.Second
	aiCallLimit = 150 * time.Second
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
	llmError string
	context  string
	jobs     map[int32]*aiJob
	next     int32
	scanned  bool
	needed   []string
	spent    time.Duration // provider time used so far (aiTimed)
}

func (it *interp) ai() *aiState {
	if it.aiSt == nil {
		it.aiSt = &aiState{jobs: map[int32]*aiJob{}, next: 1}
	}
	return it.aiSt
}

// aiNeeded lists the models the module's imports require, in catalogue order:
// complete or embed need needle3, transcribe whistle, describe mirage.
func (it *interp) aiNeeded() []string {
	s := it.ai()
	if !s.scanned {
		s.scanned = true
		var n, w, m bool
		for _, h := range it.m.Hosts {
			switch h.Registry {
			case host.IdxAiComplete, host.IdxAiEmbed:
				n = true
			case host.IdxAiTranscribe:
				w = true
			case host.IdxAiDescribe:
				m = true
			}
		}
		for i, on := range []bool{n, w, m} {
			if on {
				s.needed = append(s.needed, aiModels[i])
			}
		}
	}
	return s.needed
}

// aiModels is the model catalogue in order.
var aiModels = [3]string{"needle3", "whistle", "mirage"}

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

// aiCall performs one AI row 336-349 and reports false for any other import.
// The AI rows never enter the command log. mc may be nil in tests; the rows
// that read a sound or an image then raise 5.
func (it *interp) aiCall(mc *host.Machine, h *ir.HostImport, args []any) ([]any, bool) {
	if h.Registry < host.IdxAiReadyWait || h.Registry > host.IdxAiLlm {
		return nil, false
	}
	it.steps++ // an AI row is one step more than its call instruction, so a loop of them stays inside the step limit
	s := it.ai()
	switch h.Registry {
	case host.IdxAiLlm:
		// Browser-only. Never fetch, read a path, forward prompts or wait in the reference machine.
		var reply string
		switch host.UTF8(argU16(args, 0)) {
		case "load", "start", "json":
			s.llmError = "no engine"
		case "unload":
			s.llmError = ""
		case "error":
			reply = s.llmError
		case "progress":
			reply = "0"
		}
		return []any{it.newStr(host.UTF16(reply))}, true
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
		return it.aiStart(args, aiKindComplete), true
	case host.IdxAiEmbed:
		return it.aiStart(args, aiKindEmbed), true
	case host.IdxAiTranscribe:
		return it.aiMediaStart(mc, args, aiKindTranscribe), true
	case host.IdxAiDescribe:
		return it.aiMediaStart(mc, args, aiKindDescribe), true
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

// Job kinds, in model order of aiModels for complete/embed (needle3), whistle, mirage.
const (
	aiKindComplete = iota
	aiKindEmbed
	aiKindTranscribe
	aiKindDescribe
)

// aiModelOf is the model a job kind runs on (V3).
func aiModelOf(kind int) string {
	switch kind {
	case aiKindTranscribe:
		return "whistle"
	case aiKindDescribe:
		return "mirage"
	}
	return "needle3"
}

// aiAlloc takes the next job id, or reports false when 64 jobs are live.
func (it *interp) aiAlloc() (int32, *aiJob, bool) {
	s := it.ai()
	if len(s.jobs) >= aiMaxJobs {
		return 0, nil, false
	}
	id := s.next
	s.next++
	j := &aiJob{}
	s.jobs[id] = j
	return id, j, true
}

// aiModelOK is true when the provider has the model of the kind (J4: each job
// depends on its own model only).
func (it *interp) aiModelOK(kind int) bool {
	p := it.opts.AI
	return p != nil && p.Available(aiModelOf(kind))
}

// aiReason is the reason text of a job whose model is unavailable.
func (it *interp) aiReason(kind int) string {
	if r, ok := it.opts.AI.(AIReasoner); ok {
		if s := cutRunes(r.Reason(aiModelOf(kind)), aiMaxReason); s != "" {
			return s
		}
	}
	return "missing"
}

// aiTimed runs one provider call under the AI budget. The call gets a context
// of min(aiCallLimit, budget left). Its duration is added to the spent time and
// to the run deadline, so the program's own Timeout does not count it, whether
// the call succeeds, fails or is cancelled. A spent budget returns "time limit"
// without calling fn. A call that ran into its own limit while the run context is
// alive also reports "time limit". A cancelled run context leaves the provider's
// error alone: the run ends at its next poll, as before.
func (it *interp) aiTimed(fn func(ctx context.Context) error) error {
	s := it.ai()
	budget := it.opts.AIBudget
	if budget <= 0 {
		budget = aiRunBudget
	}
	left := budget - s.spent
	if left <= 0 {
		return &AIError{Code: 93, Detail: "time limit"}
	}
	parent := it.ctx
	if parent == nil {
		parent = context.Background()
	}
	ctx, cancel := context.WithTimeout(parent, min(aiCallLimit, left))
	start := time.Now()
	err := fn(ctx)
	d := time.Since(start)
	own := errors.Is(ctx.Err(), context.DeadlineExceeded) && parent.Err() == nil
	cancel()
	s.spent += d
	it.deadline = it.deadline.Add(d)
	if err != nil && own {
		err = &AIError{Code: 93, Detail: "time limit"}
	}
	return err
}

// aiFinish records the outcome of a provider call in the job.
func aiFinish(j *aiJob, err error) {
	if err == nil {
		j.state = aiDone
		return
	}
	j.state, j.text, j.blob = aiFailed, "", nil
	var ae *AIError
	if errors.As(err, &ae) && ae.Code == 92 {
		j.state = aiUnavailable
	}
	j.reason = cutRunes(err.Error(), aiMaxReason)
}

// aiStart starts a complete job (args: text, tools, stmt) or an embed job
// (args: text, stmt) and runs it to the end. It returns the id, or raises error 7
// at the statement when 64 jobs are live.
func (it *interp) aiStart(args []any, kind int) []any {
	if len(it.ai().jobs) >= aiMaxJobs {
		return it.stmtValue(0, 7, args)
	}
	// Parity with ai.js (unreachable from BASIC): the text is 1 to 4000 UTF-16 units.
	if n := len(argU16(args, 0)); n < 1 || n > aiMaxContext {
		return it.stmtValue(0, 5, args)
	}
	id, j, _ := it.aiAlloc()
	text := argStr(args, 0)
	if !it.aiModelOK(kind) {
		j.state, j.reason = aiUnavailable, it.aiReason(kind)
		return resI32(id)
	}
	err := it.aiTimed(func(ctx context.Context) error {
		var err error
		if kind == aiKindEmbed {
			var v []float32
			if v, err = it.opts.AI.Embed(ctx, text); err == nil {
				j.blob = host.SamplesBlob(v)
			}
		} else {
			j.text, err = it.opts.AI.Complete(ctx, it.ai().context, argStr(args, 1), text)
		}
		return err
	})
	aiFinish(j, err)
	return resI32(id)
}

// aiMediaStart starts a transcribe or describe job (args: handle, options, stmt).
// Order of checks (J24): 64 live jobs raise 7, a bad sound or image raises 5, bad
// options raise 5, then the job runs.
func (it *interp) aiMediaStart(mc *host.Machine, args []any, kind int) []any {
	if len(it.ai().jobs) >= aiMaxJobs {
		return it.stmtValue(0, 7, args)
	}
	handle, opts := argI32(args, 0), args[1].(*strObj).u
	var (
		pcm            []float32
		rgb            []byte
		tw, th         int
		rc             int32
		language, keys string
		sections       []string
	)
	if mc == nil || mc.Media == nil {
		return it.stmtValue(0, 5, args)
	}
	if kind == aiKindTranscribe {
		pcm, rc = mc.Media.SoundPCM(handle)
	} else {
		rgb, tw, th, _, _, rc = mc.Media.ImageRGB(handle, aiImageMax)
	}
	if rc != 0 {
		return it.stmtValue(0, rc, args)
	}
	var ok bool
	if kind == aiKindTranscribe {
		language, keys, ok = parseTranscribeOptions(host.UTF8(opts))
	} else {
		language, sections, ok = parseDescribeOptions(host.UTF8(opts))
	}
	if !ok {
		return it.stmtValue(0, 5, args)
	}
	id, j, _ := it.aiAlloc()
	if !it.aiModelOK(kind) {
		j.state, j.reason = aiUnavailable, it.aiReason(kind)
		return resI32(id)
	}
	err := it.aiTimed(func(ctx context.Context) error {
		var err error
		if kind == aiKindTranscribe {
			j.text, err = it.opts.AI.Transcribe(ctx, pcm, language, keys)
		} else {
			j.text, err = it.opts.AI.Describe(ctx, rgb, tw, th, engineDescribeOptions(sections), language)
		}
		return err
	})
	aiFinish(j, err)
	return resI32(id)
}

// aiImageMax is the long side an image is reduced to before a vision job.
const aiImageMax = 512

var (
	aiLanguages    = []string{"", "en", "de", "fr", "es", "it", "nl", "pl"}
	aiSectionNames = []string{"objects", "text", "scene"}
)

const aiMaxKeywords = 4000

// parseOptionObject reads a JSON object with exact key names into raw values.
// Anything that is not one object (also trailing data) is refused.
func parseOptionObject(s string) (map[string]json.RawMessage, bool) {
	dec := json.NewDecoder(strings.NewReader(s))
	var m map[string]json.RawMessage
	if err := dec.Decode(&m); err != nil || m == nil {
		return nil, false
	}
	if _, err := dec.Token(); err != io.EOF {
		return nil, false
	}
	return m, true
}

// optString decodes a raw value that must be a JSON string.
func optString(raw json.RawMessage, present bool) (string, bool) {
	if !present || len(raw) == 0 || raw[0] != '"' {
		return "", false
	}
	var v string
	if json.Unmarshal(raw, &v) != nil {
		return "", false
	}
	return v, true
}

func validLanguage(l string) bool {
	for _, c := range aiLanguages {
		if l == c {
			return true
		}
	}
	return false
}

// parseTranscribeOptions checks {"language":L,"keywords":K} (V2): exactly those
// two keys, L "" or a catalogue code, K at most 4000 UTF-16 units.
func parseTranscribeOptions(s string) (language, keywords string, ok bool) {
	m, ok := parseOptionObject(s)
	if !ok || len(m) != 2 {
		return "", "", false
	}
	lraw, lp := m["language"]
	kraw, kp := m["keywords"]
	language, lok := optString(lraw, lp)
	keywords, kok := optString(kraw, kp)
	if !lok || !kok || !validLanguage(language) || len(host.UTF16(keywords)) > aiMaxKeywords {
		return "", "", false
	}
	if strings.ContainsRune(keywords, 0) { // C6: the engine takes a C string
		return "", "", false
	}
	return language, keywords, true
}

// parseDescribeOptions checks {"language":L} or {"language":L,"sections":S} (V2):
// S holds 1 or 2 distinct names of objects, text, scene in that order.
func parseDescribeOptions(s string) (language string, sections []string, ok bool) {
	m, ok := parseOptionObject(s)
	if !ok || len(m) < 1 || len(m) > 2 {
		return "", nil, false
	}
	lraw, lp := m["language"]
	language, lok := optString(lraw, lp)
	if !lok || !validLanguage(language) {
		return "", nil, false
	}
	if len(m) == 1 {
		return language, nil, true
	}
	raw, sp := m["sections"]
	if !sp || len(raw) == 0 || raw[0] != '[' {
		return "", nil, false
	}
	var names []string
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if dec.Decode(&names) != nil || len(names) < 1 || len(names) > 2 {
		return "", nil, false
	}
	last := -1
	for _, n := range names {
		at := -1
		for i, c := range aiSectionNames {
			if n == c {
				at = i
			}
		}
		if at <= last {
			return "", nil, false
		}
		last = at
	}
	return language, names, true
}

// engineDescribeOptions builds the engine options of a describe job from the
// parsed sections (V2): "{}" or {"sections":[...]}, compact.
func engineDescribeOptions(sections []string) string {
	if len(sections) == 0 {
		return "{}"
	}
	return `{"sections":["` + strings.Join(sections, `","`) + `"]}`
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
