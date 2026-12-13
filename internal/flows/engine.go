package flows

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"time"
	"unicode/utf8"
)

// Output limits and engine defaults.
const (
	MaxOutputBytes = 5 << 20
	// MaxRunOutputBytes caps the encoded size of all successful outputs of one
	// run, the trigger's included. Decoded JSON can take about 16 times its
	// encoded size in memory, so this bounds a run to roughly 0.5 GB worst case.
	MaxRunOutputBytes    = 32 << 20
	MaxStoredOutputBytes = 256 << 10
	storedPreviewBytes   = 64 << 10
	// MaxStoredRunBytes caps what the run log keeps of one run: the stored params and outputs of
	// all its steps (each bounded by MaxStoredOutputBytes), the trigger's included. A step over
	// the rest of the budget keeps neither (storedOmitted), so a run with many large steps cannot
	// fill flows.db (E4); templates and later steps still see the full outputs.
	MaxStoredRunBytes = 4 << 20
	// storedOmittedReason marks params and outputs that the run budget left out.
	storedOmittedReason     = "run_storage_budget"
	DefaultMaxParallelNodes = 4
	// maxErrorMessageRunes caps every error message the engine records (steps,
	// error outputs, run results and summaries): node errors can carry
	// arbitrarily large tool output. Cut messages end with an ellipsis.
	maxErrorMessageRunes = 1000
	// maxErrorLabelRunes caps the node label that prefixes a run's error message.
	maxErrorLabelRunes = 80
	// defaultAbandonAfter is how long a run waits, after its context ended, for
	// nodes that do not return before it gives up on them.
	defaultAbandonAfter = 30 * time.Second
)

// RunRequest describes one run for the engine. Flow must not be modified
// during the run, nor while abandoned node workers may still read it (see
// Execute).
type RunRequest struct {
	RunID       string
	Flow        *Flow
	Revision    int
	Mode        RunMode
	TriggerNode string
	TriggerType string
	// TriggerData becomes trigger.data. Data that cannot be encoded as JSON or
	// whose trigger output would exceed MaxOutputBytes is replaced with {} (and
	// a warning is logged), so the run still starts.
	TriggerData map[string]any
	// OnlyNode limits a test run to this node and its ancestors.
	OnlyNode string
	// Timeout overrides the flow's max_run_seconds when > 0. Either way a run
	// lasts at most MaxRunSecondsLimit seconds, which the event bus relies on to
	// recognise leaked logs.
	Timeout time.Duration
	// Slot is the run's global slot, which a logic.wait gives back while it waits (A7); nil
	// without a runner.
	Slot RunSlot
	// durable is set only by the durable coordinator, never by ordinary runs.
	missionID      string
	durable        *durableRunControl
	blocks         *blockPlan
	scope          *blockRunScope
	childCollector *childCollector
	childFrame     string
	childNested    bool
}

// EventSink receives run events in order, always from the run's coordinator goroutine.
type EventSink func(RunEvent)

// Engine executes flow runs.
type Engine struct {
	reg         *Registry
	services    *Services
	logger      *slog.Logger
	parallel    int
	simulation  bool
	durableSafe bool
	// abandonAfter is the real-time grace for running nodes after the run's
	// context ended; tests shorten it.
	abandonAfter time.Duration
}

// NewEngine returns an engine that runs at most parallel nodes of one run at a time.
// A node holds its slot until it returns, including while it waits: a
// logic.wait node can hold one for up to an hour, so with the default of 4
// parallel nodes a few waiting branches block the other branches of the run.
// reg must not be nil. services must not be modified after NewEngine.
func NewEngine(reg *Registry, services *Services, logger *slog.Logger, parallel int) *Engine {
	if reg == nil {
		panic("flows: NewEngine needs a registry")
	}
	if parallel <= 0 {
		parallel = DefaultMaxParallelNodes
	}
	if logger == nil {
		logger = slog.Default()
	}
	if services == nil {
		services = &Services{}
	}
	return &Engine{reg: reg, services: services, logger: logger, parallel: parallel, abandonAfter: defaultAbandonAfter}
}

// Registry returns the engine's node registry.
func (e *Engine) Registry() *Registry { return e.reg }

// Services returns the engine's services.
func (e *Engine) Services() *Services { return e.services }

// Execute runs req to completion. Node failures and panics become run results,
// never panics. It is safe for concurrent use; each call is an independent run.
//
// A missing flow (FLOW_INVALID), one over MaxNodes or MaxEdges (FLOW_TOO_LARGE),
// one with a loop (FLOW_CYCLE) and a node definition whose port hooks panic
// (FLOW_NODE_PANIC) fail the run before any node runs; test runs execute
// unpublished drafts, so these checks are their only guard.
//
// A node whose vault secret would be sent where unchecked data says (the lint's
// UNTRUSTED_SECRET_TARGET, found once per run) fails with FLOW_PARAM_INVALID before
// it runs, live or test, whatever revision the flow was published under; its
// on_error setting decides only what follows the failure.
//
// The first terminal outcome wins: a stop signal is ignored once a node failed or the run was
// cancelled or timed out, and a stop with an error keeps its outcome over later failures. After
// a stop, nodes still running get a grace (30 s, the services clock) to finish; then they are
// cancelled, and their steps carry EffectUncertain when the node has an outward effect. One of
// them that fails under on_error "stop" after a stop with success makes the run fail. A run is
// reported cancelled or timed out only if that actually interrupted a node.
//
// Stuck nodes: after the run's context ended (failure, stop, cancel or timeout),
// Execute waits a grace period (30 s) for running nodes, then abandons the ones
// that still did not return (FLOW_NODE_ABANDONED) and returns. Trade-offs: an
// abandoned worker keeps running in the background, so its side effects may
// happen after the run is reported finished, and it may still read the run's
// data. The inner maps of RunResult.Outputs (and the flow) must therefore be
// treated as read-only.
//
// A failed node is retried per its Retry setting, except when it fails with one of
// the codes in nonRetryableCodes (invalid parameters, missing capability, denied,
// budget used up, too large): those are final at once.
//
// Known limits of node execution:
//   - A node's parameters are resolved on its worker before its timeout starts,
//     and the resolution cannot be cancelled. Expensive templates (for example
//     100 filter chains over a 5 MiB value) can take about a second.
//   - on_error "continue" routes a failed node into its first output port, except
//     logic.if ("false") and logic.switch ("default"), which continue on their
//     fail-closed branch (NodeDef.ContinuePort), with
//     {"error": {"code": ..., "message": ...}} as its output.
func (e *Engine) Execute(ctx context.Context, req RunRequest, emit EventSink) RunResult {
	if req.Mode == ModeSimulation && !e.simulation {
		return RunResult{Status: RunError, ErrorCode: "FLOW_NODE_UNAVAILABLE", ErrorMessage: "simulation requires an isolated engine"}
	}
	if req.durable != nil && (!e.durableSafe || req.Mode != ModeLive || !durableGraphAllowed(req.Flow)) {
		return RunResult{Status: RunError, ErrorCode: "FLOW_NODE_UNAVAILABLE", ErrorMessage: "durable execution requires an isolated pure graph"}
	}
	if emit == nil {
		emit = func(RunEvent) {}
	}
	return newRunState(e, req, emit).run(ctx)
}

type nodeDone struct {
	nodeID    string
	step      StepRecord
	result    ExecResult
	size      int // encoded size of result.Output, for the run-wide budget
	stored    int // bytes the run log keeps of the step's params and output (MaxStoredRunBytes)
	err       *NodeError
	cancelled bool
	abrupt    bool
	executed  bool
}

func withDefaults(def *NodeDef, params map[string]any) map[string]any {
	out := make(map[string]any, len(params)+len(def.Params))
	for k, v := range params {
		out[k] = v
	}
	for _, spec := range def.Params {
		if _, ok := out[spec.Name]; !ok && spec.Default != nil {
			out[spec.Name] = spec.Default
		}
	}
	return out
}

func clampInt(v, lo, hi int) int {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

// nonRetryableCodes are the node error codes that a retry can never fix: the node's
// own parameters (FLOW_PARAM_INVALID, FLOW_CONDITION_INVALID), a missing or refused
// capability (FLOW_AI_UNAVAILABLE, FLOW_TOOLS_UNAVAILABLE, FLOW_NODE_UNAVAILABLE,
// FLOW_TOOL_DENIED, FLOW_ACTION_RULE_REQUIRED, FLOW_SECRET_UNAVAILABLE: a vault entry that is missing or unusable is
// configuration), a used-up budget (FLOW_BUDGET_EXCEEDED) and data over the size
// limits (FLOW_OUTPUT_TOO_LARGE). It also holds the failures that follow from the
// resolved input alone, which is resolved once and so is the same on every attempt: a
// condition that cannot be evaluated (FLOW_CONDITION_FAILED), a value that does not fit
// its type (FLOW_VALUE_TYPE) and a wait-until time more than an hour away
// (FLOW_WAIT_TOO_LONG: the clock moves on between attempts, but a retry delay is no way
// to wait for it), and an AI answer cut off at its token limit (FLOW_AI_OUTPUT_CUT: the
// same request is cut off again and pays again). When an attempt fails with one of them the
// node's Retry setting is ignored and the failure is final at once, so a refusal is not
// paid for again (an ai.step under Retry 5 could otherwise make 12 model calls).
//
// Everything else is retried, in particular FLOW_NODE_FAILED, FLOW_NODE_TIMEOUT,
// FLOW_TOOL_ERROR and FLOW_AI_OUTPUT_INVALID, where a new attempt can answer
// differently. The set is a contract for node authors (see AGENTS.md): a node picks
// its code knowing this.
var nonRetryableCodes = map[string]bool{
	"FLOW_PARAM_INVALID":               true,
	"FLOW_CONDITION_INVALID":           true,
	"FLOW_CONDITION_FAILED":            true,
	"FLOW_VALUE_TYPE":                  true,
	"FLOW_WAIT_TOO_LONG":               true,
	"FLOW_AI_OUTPUT_CUT":               true,
	"FLOW_BUDGET_EXCEEDED":             true,
	"FLOW_TOOL_DENIED":                 true,
	"FLOW_TOOL_UNCERTAIN":              true,
	"FLOW_ACTION_RULE_REQUIRED":        true,
	"FLOW_NODE_UNAVAILABLE":            true,
	"FLOW_TOOLS_UNAVAILABLE":           true,
	"FLOW_AI_UNAVAILABLE":              true,
	"FLOW_SECRET_UNAVAILABLE":          true,
	"FLOW_OUTPUT_TOO_LARGE":            true,
	"FLOW_SIMULATION_FIXTURE_REQUIRED": true,
	"FLOW_BATCH_ITEM_FAILED":           true,
}

// hopeless reports whether err, a node's failure, is final whatever the Retry
// setting says (see nonRetryableCodes). It looks through wrapped errors.
func hopeless(err error) bool {
	ne := asNodeError(err)
	return ne != nil && nonRetryableCodes[ne.Code]
}

// executeNode runs one node with retries and timeouts. It runs on a worker
// goroutine and must not touch the run state. A failure with a non-retryable code
// ends the attempts at once.
//
// A refusal (see runState.checkFlow) fails the node before its parameters are even
// resolved: Execute is never called, so what it would have sent, a vault secret
// included, is not read. It is an ordinary node failure, and the node's on_error
// setting decides only what follows it.
func (e *Engine) executeNode(ctx context.Context, def *NodeDef, n *Node, in ExecInput, refusal *NodeError) nodeDone {
	d := nodeDone{nodeID: n.ID}
	step := StepRecord{NodeID: n.ID, NodeKey: n.Key, Attempt: 1, StartedAt: e.services.Now()}
	finish := func(status StepStatus) nodeDone {
		step.Status = status
		step.FinishedAt = e.services.Now()
		step.DurationMS = step.FinishedAt.Sub(step.StartedAt).Milliseconds()
		d.step = step
		return d
	}
	fail := func(ne *NodeError) nodeDone {
		// A copy, not a cut in place: the node may return a shared error value.
		// The code is the UI's translation key, so an empty one becomes FLOW_NODE_FAILED.
		code := ne.Code
		if code == "" {
			code = "FLOW_NODE_FAILED"
		}
		ne = &NodeError{Code: code, Message: truncateRunes(ne.Message, maxErrorMessageRunes)}
		d.err = ne
		step.ErrorCode, step.ErrorMessage = ne.Code, ne.Message
		return finish(StepError)
	}
	if def == nil || def.Execute == nil {
		return fail(&NodeError{Code: "NODE_TYPE_UNKNOWN", Message: "node type " + quoteForError(n.Type) + " is not available"})
	}
	if refusal != nil {
		return fail(refusal)
	}
	rawParams := withDefaults(def, n.Params)
	var params map[string]any
	var err error
	if n.Type == blockEachType {
		// A literal item array is data, not a list of templates. Only a whole
		// top-level expression is resolved by the existing resolver.
		items := rawParams["items"]
		delete(rawParams, "items")
		params, err = resolveParams(rawParams, in.Env, def.fencedParams())
		if err == nil {
			if _, ok := items.(string); ok {
				items, err = ResolveValue(items, in.Env)
			}
			params["items"] = items
		}
	} else {
		params, err = resolveParams(rawParams, in.Env, def.fencedParams())
	}
	if err != nil {
		code := "FLOW_TEMPLATE_ERROR"
		if errors.Is(err, errFencedKeyCollision) {
			code = "FLOW_PARAM_INVALID" // not retryable; the message names no key
		}
		return fail(&NodeError{Code: code, Message: err.Error()})
	}
	in.Params = params
	// The run log never keeps a typed-in credential header (S6); the node still gets the value.
	step.Params, step.ParamsTruncated, d.stored = storedParams(redactCredentialParams(n.Type, params, false))
	attempts := 1 + clampInt(n.Settings.Retry.Count, 0, MaxRetryCount)
	if singleAttempt(n.Type, params) {
		attempts = 1
	}
	// Clamp before multiplying: a huge value would overflow the duration.
	delay := time.Duration(clampInt(n.Settings.Retry.DelaySeconds, 0, MaxRetryDelaySeconds)) * time.Second
	timeout := def.Timeout(n)
	var res ExecResult
	var runErr error
	for attempt := 1; attempt <= attempts; attempt++ {
		if attempt > 1 && delay > 0 {
			if err := e.services.Sleep(ctx, delay); err != nil {
				runErr = err
				break
			}
		}
		if attempt > 1 && in.childCollector != nil && in.childFrame != "" {
			failed := step
			failed.Status = StepError
			failed.ErrorCode = asNodeError(runErr).Code
			failed.ErrorMessage = ""
			// Existing step timestamps span the node lifetime, not an attempt.
			failed.StartedAt, failed.FinishedAt, failed.DurationMS = time.Time{}, time.Time{}, 0
			in.childCollector.step(in.childFrame, failed)
		}
		// Counted only once it runs: a cancel during the delay leaves the count.
		step.Attempt = attempt
		d.executed = true
		nodeCtx, cancel := context.WithTimeout(ctx, timeout)
		res, runErr = safeExecute(nodeCtx, def.Execute, in)
		if runErr != nil && asNodeError(runErr).Code == "FLOW_TOOL_UNCERTAIN" {
			step.EffectUncertain = true
		}
		timedOut := errors.Is(nodeCtx.Err(), context.DeadlineExceeded) && ctx.Err() == nil
		cancel()
		if runErr == nil || ctx.Err() != nil {
			break
		}
		if hopeless(runErr) {
			break
		}
		if timedOut {
			runErr = &NodeError{Code: "FLOW_NODE_TIMEOUT", Message: fmt.Sprintf("the node did not finish within %s", timeout)}
		}
	}
	if runErr != nil {
		if ctx.Err() != nil {
			d.cancelled = true
			step.ErrorCode, step.ErrorMessage = "FLOW_CANCELLED", "the run was stopped"
			return finish(StepCancelled)
		}
		return fail(asNodeError(runErr))
	}
	output, data, err := normalizeOutput(res.Output)
	if err != nil {
		return fail(&NodeError{Code: "FLOW_OUTPUT_INVALID", Message: err.Error()})
	}
	if len(data) > MaxOutputBytes {
		return fail(&NodeError{Code: "FLOW_OUTPUT_TOO_LARGE", Message: fmt.Sprintf("the node produced %d bytes; the limit is %d", len(data), MaxOutputBytes)})
	}
	res.Output = output
	d.result = res
	d.size = len(data)
	step.Output, step.OutputTruncated = storedOutput(output, data)
	d.stored += storedSize(data, step.OutputTruncated)
	step.ItemCount = res.ItemCount
	if step.ItemCount == 0 {
		if items, ok := output["items"].([]any); ok {
			step.ItemCount = len(items)
		}
	}
	return finish(StepSuccess)
}

// runNode is the whole body of a node's worker goroutine. It turns a panic
// anywhere in executeNode (parameter resolution, output encoding through a
// custom MarshalJSON, ...) into a FLOW_NODE_PANIC failure, so the process never
// crashes and the coordinator always receives a result.
func (e *Engine) runNode(ctx context.Context, def *NodeDef, n *Node, in ExecInput, refusal *NodeError) (d nodeDone) {
	started := e.services.Now()
	defer func() {
		if r := recover(); r != nil {
			ne := panicError(r)
			end := e.services.Now()
			d = nodeDone{nodeID: n.ID, err: ne, step: StepRecord{NodeID: n.ID, NodeKey: n.Key, Attempt: 1,
				Status: StepError, StartedAt: started, FinishedAt: end, DurationMS: end.Sub(started).Milliseconds(),
				ErrorCode: ne.Code, ErrorMessage: ne.Message}}
			d.abrupt = true
		}
	}()
	return e.executeNode(ctx, def, n, in, refusal)
}

// exitedNode is the result a worker reports when runNode never returns
// (runtime.Goexit inside a node); the worker sends it from a deferred call.
func exitedNode(n *Node, started time.Time) nodeDone {
	ne := &NodeError{Code: "FLOW_NODE_PANIC", Message: "the node exited without a result"}
	return nodeDone{nodeID: n.ID, err: ne, abrupt: true, step: StepRecord{NodeID: n.ID, NodeKey: n.Key, Attempt: 1,
		Status: StepError, StartedAt: started, FinishedAt: started, ErrorCode: ne.Code, ErrorMessage: ne.Message}}
}

func safeExecute(ctx context.Context, fn ExecuteFunc, in ExecInput) (res ExecResult, err error) {
	defer func() {
		if r := recover(); r != nil {
			err = panicError(r)
		}
	}()
	return fn(ctx, in)
}

// panicError reports a recovered panic with a bounded message.
func panicError(r any) *NodeError {
	return &NodeError{Code: "FLOW_NODE_PANIC", Message: truncateRunes(fmt.Sprintf("the node crashed: %v", r), maxErrorMessageRunes)}
}

// normalizeOutput turns the output into plain JSON values and also returns its
// JSON encoding, whose length is the output's size. An oversized output is
// returned as nil with its encoding.
func normalizeOutput(out map[string]any) (map[string]any, []byte, error) {
	if out == nil {
		return map[string]any{}, []byte("{}"), nil
	}
	data, err := json.Marshal(out)
	if err != nil {
		return nil, nil, err
	}
	if len(data) > MaxOutputBytes {
		return nil, data, nil
	}
	var norm map[string]any
	if err := json.Unmarshal(data, &norm); err != nil {
		return nil, nil, err
	}
	if norm == nil {
		norm = map[string]any{}
	}
	return norm, data, nil
}

// storedOutput returns what the run log keeps: the output, or a preview of its
// encoding data (from normalizeOutput) when it is large.
func storedOutput(out map[string]any, data []byte) (map[string]any, bool) {
	if len(data) <= MaxStoredOutputBytes {
		return out, false
	}
	return previewOf(data), true
}

// storedParams returns what the run log keeps of a node's resolved parameters,
// bounded like outputs, and how many bytes that is. The parameters can share
// memory with the run's data (see ExecInput), so they are stored as they are
// and never modified. Parameters that cannot be encoded get a small
// placeholder; that does not fail the node.
func storedParams(params map[string]any) (map[string]any, bool, int) {
	data, err := json.Marshal(params)
	if err != nil {
		return map[string]any{"_preview": "<unserializable>"}, true, len(`{"_preview":"<unserializable>"}`)
	}
	if len(data) <= MaxStoredOutputBytes {
		return params, false, len(data)
	}
	return previewOf(data), true, storedPreviewBytes
}

// storedSize is how many bytes the run log keeps of a value whose encoding is data: all of it,
// or at most a preview when it was truncated.
func storedSize(data []byte, truncated bool) int {
	if truncated {
		return storedPreviewBytes
	}
	return len(data)
}

// storedOmitted is what a step keeps of its params or output once the run's MaxStoredRunBytes
// are used up. "_preview" keeps the shape the editor knows from truncated values.
func storedOmitted() map[string]any {
	return map[string]any{"_preview": "", "_omitted": storedOmittedReason}
}

// previewOf returns the stored preview of encoded JSON: its first
// storedPreviewBytes bytes, cut back to a rune boundary so the text stays valid
// UTF-8 (json.Marshal output is valid UTF-8).
func previewOf(data []byte) map[string]any {
	if len(data) > storedPreviewBytes {
		cut := storedPreviewBytes
		for cut > 0 && !utf8.RuneStart(data[cut]) {
			cut--
		}
		data = data[:cut]
	}
	return map[string]any{"_preview": string(data)}
}
