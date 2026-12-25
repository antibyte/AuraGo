package server

import (
	"errors"
	"net/http"

	"aurago/internal/beyond"
	"aurago/internal/beyond/oracle"
	"aurago/internal/desktop"
)

func handleBeyondOracle(s *Server, w http.ResponseWriter, r *http.Request, op string) {
	read := op == "village" || op == "chronicle"
	if !read && op != "new" && op != "start" {
		beyondNotFound(w)
		return
	}
	method, scope, operation := http.MethodPost, desktopScopeWrite, desktopWrite
	if read {
		method, scope, operation = http.MethodGet, desktopScopeRead, desktopRead
	}
	if !beyondMethod(w, r, method) {
		return
	}
	cfg, ok := beyondAuthorize(s, w, r, scope, operation)
	if !ok {
		return
	}
	if !cfg.Beyond.Enabled && !read {
		writeBeyondError(w, 403, "disabled", "Beyond is switched off.")
		return
	}
	rt, ok := s.beyondRuntimeOrError(w)
	if !ok {
		return
	}
	release := false
	if !read {
		if !rt.villageMu.TryLock() {
			writeBeyondError(w, 409, "village_busy", "A day is in progress.")
			return
		}
		release = true
		defer func() {
			if release {
				rt.villageMu.Unlock()
			}
		}()
	}
	svc, _, err := s.getDesktopService(r.Context())
	if err != nil {
		writeBeyondError(w, 503, "village_unavailable", "Desktop unavailable.")
		return
	}
	v, err := svc.OracleVillage(r.Context())
	if err != nil {
		writeBeyondError(w, 503, "village_unavailable", "Cannot load village.")
		return
	}
	if op == "chronicle" {
		writeBeyondJSON(w, 200, map[string]any{"entries": v.Chronicle})
		return
	}
	if read {
		writeBeyondJSON(w, 200, v.Dawn())
		return
	}
	var req struct {
		Locale   string `json:"locale"`
		Revision *int64 `json:"revision"`
		Confirm  bool   `json:"confirm"`
	}
	if !beyondDecode(w, r, &req, beyondStartBody) {
		return
	}
	if req.Revision == nil || *req.Revision != v.Revision {
		writeBeyondError(w, 409, "village_changed", "Village changed.")
		return
	}
	if op == "new" {
		if !req.Confirm {
			writeBeyondError(w, 400, "invalid_request", "Confirmation required.")
			return
		}
		seed, err := beyondRandomSeed()
		if err != nil {
			writeBeyondError(w, 500, "run_failed", "No seed available.")
			return
		}
		fresh := oracle.New(uint32(seed))
		fresh.Revision = v.Revision
		fresh, err = svc.SaveOracleVillage(r.Context(), fresh)
		if errors.Is(err, desktop.ErrVillageConflict) {
			writeBeyondError(w, 409, "village_changed", "Village changed.")
			return
		} else if err != nil {
			writeBeyondError(w, 503, "village_unavailable", "Village could not be replaced.")
			return
		}
		writeBeyondJSON(w, 200, fresh.Dawn())
		return
	}
	if !s.canStartEpisode(w, rt, cfg) {
		return
	}
	locale := beyondLocale(req.Locale)
	day := v.Dawn()
	state := map[string]any{"scene": day, "locale": locale}
	run, ctx, cancel, ok := s.beginBeyondRun(w, rt, beyond.KindOracle, beyondToMap(state))
	if !ok {
		return
	}
	release = false
	e := &episode{server: s, rt: rt, cfg: cfg, ctx: ctx, run: run, state: state, locale: locale}
	go func() {
		defer rt.villageMu.Unlock()
		e.play(cancel, func() string { return e.predict(svc, v, day) })
	}()
	writeBeyondJSON(w, 200, map[string]string{"run_id": run.ID})
}

func (e *episode) predict(svc *desktop.Service, previous oracle.Village, d *oracle.Day) string {
	for d.Turn < oracle.Turns {
		if !e.run.WaitReady() || e.ctx.Err() != nil {
			return beyond.ReasonStopped
		}
		a := episodeChoice{Move: "wait", Place: d.Place}
		if d.Left > 0 && !d.Goal.Won {
			e.run.Append("thinking", map[string]any{"speaker": "oracle"})
			var code string
			a, code = e.ask(episodeRole{
				part:  "You are a panicking oracle. Make today's prophecy come true via indirect coincidences. You have seven wonders. Wait costs nothing. Comment aloud on the consequences of your choice. Locations are numbered from 0 to 14. The last three are race track 12, pond 13 and square 14.",
				moves: d.Options(), places: len(oracle.Places), view: d.View(),
			})
			if code != "" {
				return code
			}
		}
		if !d.Step(a.Move, a.Place) {
			return beyond.ReasonInvalid
		}
		e.frame(d)
		e.line("oracle", "thinker", a.Text)
		if d.Pending {
			choice, code := e.ask(episodeRole{part: "You decide freely as a villager. You have no knowledge of magic or prophecies.", moves: []string{"approve", "object", "bargain"}, view: d.Witness()})
			if code != "" {
				return code
			}
			if !d.Decide(choice.Move) {
				return beyond.ReasonInvalid
			}
			e.frame(d)
			person := oracle.Tales[d.Goal.Story].Person
			voice := "professional"
			switch person {
			case 3, 5, 8, 13, 14:
				voice = "secretary"
			}
			e.line(oracle.Names[person], voice, choice.Text)
		}
		if d.Turn < oracle.Turns {
			e.pause()
		}
	}
	v, ok := d.Dusk(previous)
	if !ok || e.ctx.Err() != nil {
		return beyond.ReasonInvalid
	}
	// Only an uninterrupted day, including an unfulfilled prophecy, advances time.
	err := e.run.CompleteDay(func() (map[string]any, map[string]any, error) {
		saved, err := svc.SaveOracleVillage(e.ctx, v)
		if err != nil {
			return nil, nil, err
		}
		saved.Chronicle = nil
		d.Village = saved
		e.state["scene"] = d
		return beyondToMap(d), beyondToMap(e.state), nil
	})
	if errors.Is(err, desktop.ErrVillageConflict) {
		return "village_changed"
	} else if err != nil {
		return "village_unavailable"
	}
	return ""
}
