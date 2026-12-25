package server

import (
	"context"
	"errors"
	"net/http"
	"time"

	"aurago/internal/cydcreator"
	"github.com/gorilla/websocket"
)

func (s *Server) cydRetest(w http.ResponseWriter, r *http.Request, p map[string]string) {
	var body struct{}
	if !cydDecodeJSON(w, r, cydSmallBodyLimit, &body) {
		return
	}
	b, err := s.CYDCreator.Retest(r.Context(), p["id"])
	if err != nil {
		s.cydError(w, r, err)
		return
	}
	cydWriteJSON(w, http.StatusAccepted, map[string]any{"build": b})
}

// Scope input, network permission and the stop action to a single upgraded
// connection. No bearer URL, public emulator port or reconnectable session ID.
func (s *Server) cydSimulate(w http.ResponseWriter, r *http.Request, p map[string]string) {
	if r.Method != http.MethodGet || r.Header.Get("Origin") == "" || !checkCSRFOriginWithPolicy(r, true) {
		cydWriteError(w, http.StatusForbidden, cydcreator.CodeBadRequest, "same origin required", nil)
		return
	}
	upgrade := websocket.Upgrader{HandshakeTimeout: 5 * time.Second}
	ws, err := upgrade.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer ws.Close()
	defer func() {
		_ = ws.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.CloseNormalClosure, ""), time.Now().Add(time.Second))
	}()
	ws.SetReadLimit(512)
	_ = ws.SetReadDeadline(time.Now().Add(10 * time.Second))
	var init struct {
		Setup  bool
		Target string
	}
	if ws.ReadJSON(&init) != nil {
		return
	}
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	input := make(chan cydcreator.SimulatorInput, 16)
	go func() {
		defer cancel()
		for {
			_ = ws.SetReadDeadline(time.Now().Add(90 * time.Second))
			var v struct {
				X, Y             int
				Down, Stop, Ping bool
			}
			if ws.ReadJSON(&v) != nil || v.Stop {
				return
			}
			if v.Ping {
				continue
			}
			select {
			case <-ctx.Done():
				return
			case input <- cydcreator.SimulatorInput{X: v.X, Y: v.Y, Down: v.Down}:
			}
		}
	}()
	send := func(e cydcreator.SimulatorEvent) error {
		_ = ws.SetWriteDeadline(time.Now().Add(5 * time.Second))
		return ws.WriteJSON(e)
	}
	err = s.CYDCreator.Simulate(ctx, p["id"], init.Setup, init.Target, input, send)
	if err != nil && ctx.Err() == nil {
		reason := "runtime"
		switch {
		case errors.Is(err, cydcreator.ErrSimulationUnsupported):
			reason = "unsupported"
		case errors.Is(err, errCYDTarget):
			reason = "denied"
		case cydcreator.ErrorCode(err) == cydcreator.CodeBusy:
			reason = "busy"
		}
		_ = send(cydcreator.SimulatorEvent{Type: "error", Text: reason})
	}
}
