package server

import (
	"context"
	"crypto/rand"
	"encoding/binary"
	"net/http"
	"strings"

	"github.com/sashabaranov/go-openai"

	"aurago/internal/beyond"
	"aurago/internal/beyond/robinson"
	"aurago/internal/config"
	"aurago/internal/llm"
)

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
	state := beyondRobinsonState{World: world.Snapshot(), Persona: persona, Seed: world.Seed}
	run, ctx, cancel, ok := s.beginBeyondRun(w, rt, beyond.KindRobinson, beyondToMap(state))
	if !ok {
		return
	}
	go s.runBeyondRobinson(ctx, cancel, run, rt, cfg, world, persona, beyondLocale(req.Locale))
	writeBeyondJSON(w, http.StatusOK, map[string]string{"run_id": run.ID})
}

// runBeyondRobinson drives the island with at most one world tool per step. A cut answer gets one retry
// when the route has room for a larger output allowance.
func (s *Server) runBeyondRobinson(ctx context.Context, cancel context.CancelFunc, run *beyond.Run, rt *beyondRuntime, cfg *config.Config, world *robinson.World, persona beyond.Persona, locale string) {
	defer cancel()
	defer rt.store.Sweep()
	run.Append("snapshot", map[string]any{"seed": world.Seed})

	gcfg, _, _, err := s.beyondRouteConfig(cfg)
	switch {
	case err != nil:
		beyondFinish(run, beyond.StatusFailed, beyond.ReasonNoModel)
		return
	case beyondLLMOverride == nil && !llm.ResolveConfigProviderCapabilities(gcfg).ToolCalling:
		beyondFinish(run, beyond.StatusFailed, beyond.ReasonNoTools)
		return
	}
	run.SetStatus(beyond.StatusRunning, "")

	var log []robinson.Entry
	thinking := 0
	personaBody := beyondPersonaBody(cfg, persona.ID)
	personaTraits := beyondPersonaTraits(cfg, persona.ID)
	for step := 1; step <= cfg.Beyond.Robinson.MaxSteps; step++ {
		if reason, done := beyondEndReason(ctx, run); done {
			beyondFinish(run, beyond.StatusStopped, reason)
			return
		}
		system, user := robinson.Build(robinson.PromptInput{
			PersonaName: persona.Name, PersonaBody: personaBody, PersonaTraits: personaTraits, Locale: locale, World: world, Log: log,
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
			meta.attempt++
			reason, err = s.beyondCall(ctx, rt, cfg, &meta, complete)
		}
		if err != nil && ctx.Err() != nil {
			if end, done := beyondEndReason(ctx, run); done {
				beyondFinish(run, beyond.StatusStopped, end)
				return
			}
		}
		if reason != "" {
			beyondFinish(run, beyond.StatusFailed, reason)
			return
		}
		if thought := beyondCleanText(text); thought != "" {
			run.Append("thought", map[string]any{"step": step, "text": thought})
		}
		if len(calls) == 0 {
			thinking++
			if thinking >= beyondMaxThinking {
				beyondFinish(run, beyond.StatusFinished, beyond.ReasonGaveUp)
				return
			}
			continue
		}
		thinking = 0

		call, parseErr := robinson.ParseCall(calls[0].Function.Name, []byte(calls[0].Function.Arguments))
		var res robinson.Result
		if parseErr != nil {
			res = robinson.RejectCall(world)
		} else {
			res = robinson.Dispatch(world, call)
		}
		entry := robinson.NewEntry(world, call, res)
		log = append(log, entry)
		if len(log) > robinson.MaxLogEntries {
			log = log[len(log)-robinson.MaxLogEntries:]
		}
		run.Append("action", map[string]any{
			"step": entry.Step, "tool": entry.Tool, "args": entry.Args, "ok": res.OK, "error": res.Error,
			"minutes": res.Minutes, "facts": res.Facts, "fx": res.FX, "world": res.World,
			"ignored": len(calls) - 1,
		})
		run.SetSnapshot(beyondToMap(beyondRobinsonState{World: world.Snapshot(), Persona: persona, Seed: world.Seed}))
		switch {
		case world.Agent.Dead:
			beyondFinish(run, beyond.StatusFinished, beyond.ReasonDead)
			return
		case world.Failed():
			beyondFinish(run, beyond.StatusFailed, beyond.ReasonInvalid)
			return
		case world.Clock.Day > cfg.Beyond.Robinson.MaxDays:
			beyondFinish(run, beyond.StatusFinished, beyond.ReasonTimeLimit)
			return
		}
	}
	beyondFinish(run, beyond.StatusFinished, beyond.ReasonLimit)
}
