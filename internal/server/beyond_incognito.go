package server

import (
	"net/http"

	"aurago/internal/beyond"
	"aurago/internal/beyond/incognito"
	"aurago/internal/beyond/stuhkreis"
)

func handleBeyondIncognito(s *Server, w http.ResponseWriter, r *http.Request, op string) {
	if !beyondMethod(w, r, http.MethodPost) {
		return
	}
	cfg, ok := beyondAuthorize(s, w, r, desktopScopeWrite, desktopWrite)
	if !ok {
		return
	}
	if !cfg.Beyond.Enabled {
		writeBeyondError(w, 403, "disabled", "Beyond is switched off.")
		return
	}
	rt, ok := s.beyondRuntimeOrError(w)
	if !ok {
		return
	}
	if op == "cast" {
		if !beyondDecodeOptional(w, r, &struct{}{}, beyondCastBody) {
			return
		}
		cast, err := stuhkreis.DrawCast(beyondHasPersonaText(cfg), nil)
		if err != nil {
			writeBeyondError(w, 503, "not_enough_personas", "Not enough personalities.")
			return
		}
		cast.Seats = cast.Seats[:3:3]
		rt.troupes.Add(cast)
		writeBeyondJSON(w, 200, cast)
		return
	}
	var req struct {
		ID      string `json:"cast_id"`
		Mission string `json:"mission"`
		Locale  string `json:"locale"`
	}
	if !beyondDecode(w, r, &req, beyondStartBody) {
		return
	}
	if incognito.Find(req.Mission) == nil {
		writeBeyondError(w, 400, "invalid_request", "Unknown mission.")
		return
	}
	if !s.canStartEpisode(w, rt, cfg) {
		return
	}
	cast, ok := rt.troupes.Peek(req.ID)
	if !ok {
		writeBeyondError(w, 404, "unknown_cast", "Cast expired.")
		return
	}
	seed, err := beyondRandomSeed()
	if err != nil {
		writeBeyondError(w, 500, "run_failed", "No seed available.")
		return
	}
	stage := incognito.New(req.Mission, seed)
	locale := beyondLocale(req.Locale)
	state := map[string]any{"cast": cast, "scene": stage, "locale": locale}
	run, ctx, cancel, ok := s.beginBeyondRun(w, rt, beyond.KindIncognito, beyondToMap(state))
	if !ok {
		return
	}
	if _, ok = rt.troupes.Take(req.ID); !ok {
		run.Stop()
		run.SetStatus(beyond.StatusStopped, beyond.ReasonStopped)
		cancel()
		writeBeyondError(w, 404, "unknown_cast", "Cast expired.")
		return
	}
	e := &episode{server: s, rt: rt, cfg: cfg, ctx: ctx, run: run, state: state, locale: locale}
	go e.play(cancel, func() string { return e.disguise(stage, cast) })
	writeBeyondJSON(w, 200, map[string]string{"run_id": run.ID})
}

func (e *episode) disguise(stage *incognito.Stage, cast stuhkreis.Cast) string {
	for stage.Outcome == "" {
		var actions [3]incognito.Decision
		// Collect all three decisions before publishing or applying any of them.
		for i, seat := range cast.Seats {
			part := "You are one of three raccoons in one trench coat. Complete the mission while passing for one human. Do not narrate. Tap or nudge a neighbor, whisper at risk of discovery, or signal none. "
			if i == 0 {
				part += "You are the face. Speak to the human unless whispering to teammates. Always supply a spoken line."
			} else {
				part += "You cannot talk to humans. Text must be empty unless you whisper to your teammates."
			}
			e.run.Append("thinking", map[string]any{"speaker": incognito.Roles[i]})
			a, reason := e.ask(episodeRole{part: part, profile: beyondPersonaBody(e.cfg, seat.Persona) + "\n" + beyondPersonaTraits(e.cfg, seat.Persona), view: stage.View(i), moves: incognito.Moves[i], signals: incognito.Signals, accept: func(a episodeChoice) bool {
				return (incognito.Decision{Move: a.Move, Signal: a.Signal, Text: a.Text}).Valid(i)
			}})
			if reason != "" {
				return reason
			}
			actions[i] = incognito.Decision{Move: a.Move, Signal: a.Signal, Text: a.Text}
		}
		if e.ctx.Err() != nil || !stage.Resolve(actions) {
			return beyond.ReasonInvalid
		}
		line := actions[0].Text
		if actions[0].Signal == "whisper" {
			line = ""
		}
		var reply episodeChoice
		if stage.Outcome != "exposed" {
			a, reason := e.ask(episodeRole{part: "You are a human in a comedy. You know only what you see and hear. Respond to your guest. Probe suspicious behavior, trust a convincing performance or remain neutral.", view: stage.Public(line), moves: []string{"trust", "probe", "neutral"}})
			if reason != "" {
				return reason
			}
			reply = a
			stage.React(reply.Move, reply.Text)
		}
		if e.ctx.Err() != nil {
			return beyond.ReasonStopped
		}
		e.frame(stage)
		for i, a := range actions {
			e.line(incognito.Roles[i], cast.Seats[i].Persona, a.Text)
		}
		e.line("host", map[string]string{"kindergarten": "secretary", "restaurant": "servant", "apartment": "professional", "wedding": "friend", "driving": "thinker"}[stage.Mission], reply.Text)
		if stage.Outcome == "" {
			e.pause()
		}
	}
	return ""
}
