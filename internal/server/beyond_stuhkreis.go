package server

import (
	"context"
	"net/http"
	"strings"
	"time"

	"aurago/internal/beyond"
	"aurago/internal/beyond/stuhkreis"
	"aurago/internal/config"
)

// beyondStuhkreisStartRequest is the body of POST stuhkreis/start.
type beyondStuhkreisStartRequest struct {
	CastID   string `json:"cast_id"`
	TopicID  string `json:"topic_id"`
	Locale   string `json:"locale"`
	MaxTurns int    `json:"max_turns,omitempty"`
}

// beyondStuhkreisState is the state a client starts from: the cast, the topic and the transcript so far.
type beyondStuhkreisState struct {
	Cast   stuhkreis.Cast   `json:"cast"`
	Topic  beyondTopic      `json:"topic"`
	Locale string           `json:"locale"`
	Turns  []stuhkreis.Turn `json:"turns"`
}

// handleBeyondCast answers POST stuhkreis/cast with four different personas in random order. The cast stays
// valid for ten minutes and is consumed by the start. The body is optional and carries nothing in version 1;
// unknown fields and oversized bodies are refused.
func handleBeyondCast(s *Server, w http.ResponseWriter, r *http.Request) {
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
	var req struct{}
	if !beyondDecodeOptional(w, r, &req, beyondCastBody) {
		return
	}
	rt, ok := s.beyondRuntimeOrError(w)
	if !ok {
		return
	}
	cast, err := stuhkreis.DrawCast(beyondHasPersonaText(cfg), nil)
	if err != nil {
		writeBeyondError(w, http.StatusServiceUnavailable, "not_enough_personas", "Too few personalities have a text.")
		return
	}
	rt.casts.Add(cast)
	writeBeyondJSON(w, http.StatusOK, cast)
}

// handleBeyondStuhkreisStart answers POST stuhkreis/start with the id of the new run.
func handleBeyondStuhkreisStart(s *Server, w http.ResponseWriter, r *http.Request) {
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
	var req beyondStuhkreisStartRequest
	if !beyondDecode(w, r, &req, beyondStartBody) {
		return
	}
	topic, found := beyond.TopicByID(strings.TrimSpace(req.TopicID))
	if !found {
		writeBeyondError(w, http.StatusNotFound, "unknown_topic", "This topic is not known.")
		return
	}
	locale := beyondLocale(req.Locale)
	text, ok := beyondTopicText(locale, topic)
	if !ok {
		writeBeyondError(w, http.StatusNotFound, "unknown_topic", "This topic has no text in this language.")
		return
	}
	maxTurns := cfg.Beyond.Stuhkreis.MaxTurns
	if req.MaxTurns != 0 {
		if req.MaxTurns < 4 || req.MaxTurns > 60 {
			writeBeyondError(w, http.StatusBadRequest, "invalid_request", "The number of turns is out of range.")
			return
		}
		maxTurns = req.MaxTurns
	}
	rt, ok := s.beyondRuntimeOrError(w)
	if !ok {
		return
	}
	castID := strings.TrimSpace(req.CastID)
	cast, ok := rt.casts.Peek(castID)
	if !ok {
		writeBeyondError(w, http.StatusNotFound, "unknown_cast", "This cast is not known.")
		return
	}
	state := beyondStuhkreisState{
		Cast: cast, Locale: locale, Turns: []stuhkreis.Turn{},
		Topic: beyondTopic{ID: topic.ID, Level: topic.Level, Category: topic.Category, Text: text},
	}
	run, ctx, cancel, ok := s.beginBeyondRun(w, rt, beyond.KindStuhkreis, beyondToMap(state))
	if !ok {
		return
	}
	if _, ok := rt.casts.Take(castID); !ok {
		cancel()
		run.Stop()
		writeBeyondError(w, http.StatusNotFound, "unknown_cast", "This cast is not known.")
		return
	}
	go s.runBeyondStuhkreis(ctx, cancel, run, rt, cfg, state, maxTurns)
	writeBeyondJSON(w, http.StatusOK, map[string]string{"run_id": run.ID})
}

// runBeyondStuhkreis is the goroutine of a discussion: one model call per contribution, a pause between them,
// and an event for every contribution.
func (s *Server) runBeyondStuhkreis(ctx context.Context, cancel context.CancelFunc, run *beyond.Run, rt *beyondRuntime, cfg *config.Config, state beyondStuhkreisState, maxTurns int) {
	defer cancel()
	defer rt.store.Sweep()
	session := stuhkreis.NewSession(state.Cast, state.Topic.ID, state.Topic.Text, state.Locale)
	run.SetStatus(beyond.StatusRunning, "")
	addressed := ""
	for turn := 0; turn < maxTurns; turn++ {
		if reason, done := beyondEndReason(ctx, run); done {
			beyondFinish(run, beyond.StatusStopped, reason)
			return
		}
		seatNo := session.NextSeat(addressed)
		seat, _ := session.Seat(seatNo)
		run.Append("thinking", map[string]any{"seat": seatNo})

		others := make([]stuhkreis.Other, 0, stuhkreis.Seats-1)
		for _, other := range session.Others(seatNo) {
			others = append(others, stuhkreis.Other{Name: other.Name, Summary: stuhkreis.ShortSummary(beyondPersonaBody(cfg, other.Persona))})
		}
		system, user := stuhkreis.Build(stuhkreis.PromptInput{
			Speaker: stuhkreis.Speaker{
				Seat: seatNo, Name: seat.Name,
				Body:   beyondPersonaBody(cfg, seat.Persona),
				Traits: beyondPersonaTraits(cfg, seat.Persona),
			},
			Others: others, TopicText: state.Topic.Text, Locale: state.Locale, Recent: session.Recent(),
		})
		reply, reason, err := s.beyondStuhkreisTurn(ctx, rt, cfg, run, turn+1, system, user, state.Cast, seatNo)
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
		contribution := stuhkreis.Turn{
			Seat: seatNo, Persona: seat.Persona, Name: seat.Name,
			Text: reply.Message, Mood: reply.Mood, Addressed: reply.Addressed,
		}
		session.Add(contribution)
		run.Append("turn", map[string]any{
			"seat": seatNo, "persona": seat.Persona, "name": seat.Name,
			"text": reply.Message, "mood": reply.Mood, "addressed": reply.Addressed,
		})
		state.Turns = session.Turns()
		run.SetSnapshot(beyondToMap(state))
		addressed = reply.Addressed

		if delay := cfg.Beyond.Stuhkreis.TurnDelayMs; delay > 0 {
			select {
			case <-time.After(time.Duration(delay) * time.Millisecond):
			case <-ctx.Done():
			}
		}
	}
	beyondFinish(run, beyond.StatusFinished, beyond.ReasonLimit)
}

// beyondStuhkreisTurn makes the call of one contribution. An answer that does not fit the schema gets exactly
// one retry without the strict schema; a second invalid answer ends the run.
func (s *Server) beyondStuhkreisTurn(ctx context.Context, rt *beyondRuntime, cfg *config.Config, run *beyond.Run, step int,
	system, user string, cast stuhkreis.Cast, seat int) (stuhkreis.Reply, string, error) {
	meta := beyondCallMeta{run: run.ID, kind: run.Kind, step: step}
	var raw string
	reason, err := s.beyondCall(ctx, rt, cfg, meta, func(callCtx context.Context, route *beyondRoute) error {
		var callErr error
		raw, callErr = s.beyondCompleteJSON(callCtx, route, system, user, stuhkreis.Schema(cast, seat), beyondStuhkreisTemperature, beyondStuhkreisTokens)
		return callErr
	})
	if err != nil || reason != "" {
		return stuhkreis.Reply{}, reason, err
	}
	reply, parseErr := stuhkreis.ParseReply([]byte(raw), cast, seat)
	if parseErr == nil {
		return reply, "", nil
	}
	reason, err = s.beyondCall(ctx, rt, cfg, meta, func(callCtx context.Context, route *beyondRoute) error {
		var callErr error
		raw, callErr = s.beyondCompleteJSON(callCtx, route, system, user, nil, beyondStuhkreisTemperature, beyondStuhkreisTokens)
		return callErr
	})
	if err != nil || reason != "" {
		return stuhkreis.Reply{}, reason, err
	}
	reply, parseErr = stuhkreis.ParseReply([]byte(raw), cast, seat)
	if parseErr != nil {
		return stuhkreis.Reply{}, beyond.ReasonInvalid, parseErr
	}
	return reply, "", nil
}
