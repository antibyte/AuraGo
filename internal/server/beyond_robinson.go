package server

import (
	"context"
	"crypto/rand"
	"encoding/binary"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/sashabaranov/go-openai"

	"aurago/internal/beyond"
	"aurago/internal/beyond/robinson"
	"aurago/internal/config"
	"aurago/internal/llm"
)

const beyondRobinsonCallDeadline = 2 * time.Minute

// beyondRobinsonStartRequest is the body of POST robinson/start.
type beyondRobinsonStartRequest struct {
	Locale  string  `json:"locale"`
	Persona string  `json:"persona,omitempty"`
	Seed    *uint64 `json:"seed,omitempty"`
}

// beyondRobinsonState is the state a client starts from: the whole island and the persona of the castaway.
type beyondRobinsonState struct {
	World   robinson.Snapshot `json:"world"`
	Persona beyond.Persona    `json:"persona"`
	Seed    uint64            `json:"seed"`
	// Steps are the steps the agent has taken, Budget the steps it may take in all.
	Steps  int `json:"steps"`
	Budget int `json:"budget"`
}

// beyondRobinsonSession is everything a Robinson run needs to go on: the island, the log of the
// steps and the persona. A run that ran out of steps keeps its session, so that the steps can be
// filled up and the agent can continue where it stopped.
type beyondRobinsonSession struct {
	world   *robinson.World
	log     []robinson.Entry
	persona beyond.Persona
	locale  string
	// steps are the steps the run has taken so far.
	steps int
}

// beyondRandomSeed draws a non-zero 64-bit seed.
func beyondRandomSeed() (uint64, error) {
	var buf [8]byte
	if _, err := rand.Read(buf[:]); err != nil {
		return 0, err
	}
	if v := binary.BigEndian.Uint64(buf[:]); v != 0 {
		return v, nil
	}
	return 1, nil
}

// beyondRobinsonPersona returns the requested persona, or a random one; a persona without a personality text
// is not available.
func (s *Server) beyondRobinsonPersona(cfg *config.Config, id string) (beyond.Persona, bool) {
	if id != "" {
		p, ok := beyond.PersonaByID(id)
		if !ok || beyondPersonaBody(cfg, id) == "" {
			return beyond.Persona{}, false
		}
		return p, true
	}
	hasText := beyondHasPersonaText(cfg)
	pool := make([]beyond.Persona, 0, len(beyond.Personas))
	for _, p := range beyond.Personas {
		if hasText(p.ID) {
			pool = append(pool, p)
		}
	}
	if len(pool) == 0 {
		return beyond.Persona{}, false
	}
	v, err := beyondRandomSeed()
	if err != nil {
		return beyond.Persona{}, false
	}
	return pool[v%uint64(len(pool))], true
}

// handleBeyondRobinsonStart answers POST robinson/start with the id of the new run.
func handleBeyondRobinsonStart(s *Server, w http.ResponseWriter, r *http.Request) {
	if !beyondMethod(w, r, http.MethodPost) {
		return
	}
	cfg, ok := beyondAuthorize(s, w, r, desktopScopeWrite, desktopWrite)
	if !ok {
		return
	}
	if !cfg.Beyond.Enabled {
		writeBeyondError(w, http.StatusForbidden, "disabled", "Beyond is switched off.")
		return
	}
	var req beyondRobinsonStartRequest
	if !beyondDecode(w, r, &req, beyondStartBody) {
		return
	}
	rt, ok := s.beyondRuntimeOrError(w)
	if !ok {
		return
	}
	persona, ok := s.beyondRobinsonPersona(cfg, strings.TrimSpace(req.Persona))
	if !ok {
		writeBeyondError(w, http.StatusBadRequest, "invalid_request", "This personality is not available.")
		return
	}
	seed := cfg.Beyond.Robinson.Seed
	if req.Seed != nil {
		seed = *req.Seed
	}
	if seed == 0 {
		drawn, err := beyondRandomSeed()
		if err != nil {
			writeBeyondError(w, http.StatusInternalServerError, "run_failed", "The run could not be started.")
			return
		}
		seed = drawn
	}
	world, err := robinson.Generate(seed)
	if err != nil {
		writeBeyondError(w, http.StatusServiceUnavailable, "island_failed", "No island could be generated for this seed.")
		return
	}
	sess := &beyondRobinsonSession{world: world, persona: persona, locale: beyondLocale(req.Locale)}
	state := beyondRobinsonState{
		World: world.Snapshot(), Persona: persona, Seed: world.Seed,
		Steps: 0, Budget: cfg.Beyond.Robinson.MaxSteps,
	}
	run, ctx, cancel, ok := s.beginBeyondRun(w, rt, beyond.KindRobinson, beyondToMap(state))
	if !ok {
		return
	}
	run.SetStepBudget(cfg.Beyond.Robinson.MaxSteps)
	rt.setRobinsonSession(run.ID, sess)
	go s.runBeyondRobinson(ctx, cancel, run, rt, cfg, sess)
	writeBeyondJSON(w, http.StatusOK, map[string]string{"run_id": run.ID})
}

// beyondRobinsonStepsRequest is the body of POST run/{id}/steps.
type beyondRobinsonStepsRequest struct {
	Steps int `json:"steps"`
}

// handleBeyondRunSteps answers POST run/{id}/steps. It fills up the steps of a Robinson run: a
// running run gets more steps, a run that ran out of steps goes on where it stopped.
func handleBeyondRunSteps(s *Server, w http.ResponseWriter, r *http.Request, id string) {
	if !beyondMethod(w, r, http.MethodPost) {
		return
	}
	cfg, ok := beyondAuthorize(s, w, r, desktopScopeWrite, desktopWrite)
	if !ok {
		return
	}
	var req beyondRobinsonStepsRequest
	if !beyondDecode(w, r, &req, beyondStartBody) {
		return
	}
	if req.Steps < 1 || req.Steps > beyondMaxRefillSteps {
		writeBeyondError(w, http.StatusBadRequest, "invalid_request", "The number of steps is not valid.")
		return
	}
	rt, ok := s.beyondRuntimeOrError(w)
	if !ok {
		return
	}
	id = strings.TrimSpace(id)
	run, found := rt.store.Get(id)
	if !found {
		writeBeyondError(w, http.StatusNotFound, "unknown_run", "This run is not known.")
		return
	}
	if run.Kind != beyond.KindRobinson {
		writeBeyondError(w, http.StatusBadRequest, "wrong_run", "This run has no steps to fill up.")
		return
	}
	resumed := false
	if !run.Active() {
		// The run has ended: it only goes on when it ran out of steps and still holds its island.
		sess, held := rt.robinsonSession(id)
		_, reason, _ := run.State()
		if !held || reason != beyond.ReasonLimit {
			writeBeyondError(w, http.StatusConflict, "run_ended", "This run cannot go on.")
			return
		}
		budget := run.AddSteps(req.Steps)
		run.SetStatus(beyond.StatusRunning, "")
		if err := s.beyondRobinsonGo(rt, run, cfg, sess); err != nil {
			rt.dropRobinsonSession(id)
			beyondFinish(run, beyond.StatusFailed, beyond.ReasonRevoked)
			writeBeyondError(w, http.StatusForbidden, "desktop_readonly", "The desktop does not allow this action.")
			return
		}
		resumed = true
		writeBeyondJSON(w, http.StatusOK, map[string]any{"ok": true, "steps": budget, "resumed": resumed})
		return
	}
	// The run is still working: it simply gets more steps.
	budget := run.AddSteps(req.Steps)
	writeBeyondJSON(w, http.StatusOK, map[string]any{"ok": true, "steps": budget, "resumed": resumed})
}

// beyondRobinsonGo starts the goroutine of a Robinson run. The run keeps the context of its
// goroutine, so that stopping the run still works after a pause.
func (s *Server) beyondRobinsonGo(rt *beyondRuntime, run *beyond.Run, cfg *config.Config, sess *beyondRobinsonSession) error {
	ctx, cancel, err := s.beginDesktopBackgroundRun(beyondRobinsonTimeout)
	if err != nil {
		return err
	}
	run.SetCancel(cancel)
	go s.runBeyondRobinson(ctx, cancel, run, rt, cfg, sess)
	return nil
}

// waitBeyondRobinsonRetry gives a transient provider failure a bounded, cancellable backoff.
func waitBeyondRobinsonRetry(ctx context.Context, err error) bool {
	switch llm.ClassifyError(err) {
	case llm.ErrCategoryRateLimit, llm.ErrCategoryTemporaryTransport:
	case llm.ErrCategoryContextDeadline:
		if !errors.Is(err, context.DeadlineExceeded) {
			return false
		}
	default:
		return false
	}
	delay := max(time.Second, llm.GetRetryAfter(err))
	if delay > beyondRobinsonCallDeadline || ctx.Err() != nil {
		return false
	}
	select {
	case <-ctx.Done():
		return false
	case <-time.After(delay):
		return ctx.Err() == nil
	}
}

// runBeyondRobinson drives the island with at most one world tool per step. Each step can retry one
// transient provider failure or one cut answer with room for a larger output allowance.
// The island is kept when the step budget is used up so the run can continue with more steps.
func (s *Server) runBeyondRobinson(ctx context.Context, cancel context.CancelFunc, run *beyond.Run, rt *beyondRuntime, cfg *config.Config, sess *beyondRobinsonSession) {
	defer cancel()
	defer func() {
		rt.store.Sweep()
		rt.sweepRobinson()
	}()
	run.Append("snapshot", map[string]any{"seed": sess.world.Seed})

	gcfg, _, _, err := s.beyondRouteConfig(cfg)
	switch {
	case err != nil:
		rt.dropRobinsonSession(run.ID)
		beyondFinish(run, beyond.StatusFailed, beyond.ReasonNoModel)
		return
	case beyondLLMOverride == nil && !llm.ResolveConfigProviderCapabilities(gcfg).ToolCalling:
		rt.dropRobinsonSession(run.ID)
		beyondFinish(run, beyond.StatusFailed, beyond.ReasonNoTools)
		return
	}
	if status, _, _ := run.State(); status != beyond.StatusRunning {
		run.SetStatus(beyond.StatusRunning, "")
	}

	world := sess.world
	persona := sess.persona
	thinking := 0
	personaBody := beyondPersonaBody(cfg, persona.ID)
	personaTraits := beyondPersonaTraits(cfg, persona.ID)
	// finish ends the run for good: the island is not kept.
	finish := func(status beyond.Status, reason string) {
		rt.dropRobinsonSession(run.ID)
		beyondFinish(run, status, reason)
	}
	for step := sess.steps + 1; ; step++ {
		if step > run.StepBudget() {
			// The steps are used up. The run keeps its island and its log; the steps can be filled up.
			beyondFinish(run, beyond.StatusFinished, beyond.ReasonLimit)
			return
		}
		if reason, done := beyondEndReason(ctx, run); done {
			finish(beyond.StatusStopped, reason)
			return
		}
		system, user := robinson.Build(robinson.PromptInput{
			PersonaName: persona.Name, PersonaBody: personaBody, PersonaTraits: personaTraits,
			Locale: sess.locale, World: world, Log: sess.log,
		})
		var text string
		var calls []openai.ToolCall
		meta := beyondCallMeta{run: run.ID, kind: run.Kind, step: step, attempt: 1}
		var retry beyondRetry
		complete := func(callCtx context.Context, route *beyondRoute) error {
			var callErr error
			text, calls, callErr = s.beyondCompleteTools(callCtx, route, system, user, retry)
			return callErr
		}
		reason, err := s.beyondCall(ctx, rt, cfg, &meta, complete)
		if reason == beyond.ReasonCut && meta.output.limit < meta.output.room && ctx.Err() == nil {
			retry = beyondRetry{expand: true, afterCut: meta.output.limit}
		}
		if retry.expand || (reason == beyond.ReasonProvider && waitBeyondRobinsonRetry(ctx, err)) {
			meta.attempt++
			reason, _ = s.beyondCall(ctx, rt, cfg, &meta, complete)
		}
		if end, done := beyondEndReason(ctx, run); done {
			finish(beyond.StatusStopped, end)
			return
		}
		if reason != "" {
			finish(beyond.StatusFailed, reason)
			return
		}
		if thought := beyondCleanText(text); thought != "" {
			run.Append("thought", map[string]any{"step": step, "text": thought})
		}
		if len(calls) == 0 {
			thinking++
			if thinking >= beyondMaxThinking {
				finish(beyond.StatusFinished, beyond.ReasonGaveUp)
				return
			}
			sess.steps = step
			continue
		}
		thinking = 0

		call, parseErr := robinson.ParseCall(calls[0].Function.Name, []byte(calls[0].Function.Arguments))
		// What the call acts on, read before the world changes it: the client names the action of the
		// agent in plain text and needs to know what it took, used or stacked.
		subject, target := world.ActionTypes(call.Args)
		var res robinson.Result
		if parseErr != nil {
			res = robinson.RejectCall(world)
		} else {
			res = robinson.Dispatch(world, call)
		}
		entry := robinson.NewEntry(world, call, res)
		sess.log = append(sess.log, entry)
		if len(sess.log) > robinson.MaxLogEntries {
			sess.log = sess.log[len(sess.log)-robinson.MaxLogEntries:]
		}
		sess.steps = step
		run.Append("action", map[string]any{
			"step": entry.Step, "tool": entry.Tool, "args": entry.Args, "ok": res.OK, "error": res.Error,
			"minutes": res.Minutes, "facts": res.Facts, "fx": res.FX, "world": res.World,
			"subject": subject, "target": target,
			"ignored": len(calls) - 1,
			"steps":   sess.steps, "budget": run.StepBudget(),
		})
		run.SetSnapshot(beyondToMap(beyondRobinsonState{
			World: world.Snapshot(), Persona: persona, Seed: world.Seed,
			Steps: sess.steps, Budget: run.StepBudget(),
		}))
		switch {
		case world.Agent.Dead:
			finish(beyond.StatusFinished, beyond.ReasonDead)
			return
		case world.Failed():
			finish(beyond.StatusFailed, beyond.ReasonInvalid)
			return
		case world.Clock.Day > cfg.Beyond.Robinson.MaxDays:
			finish(beyond.StatusFinished, beyond.ReasonTimeLimit)
			return
		}
	}
}
