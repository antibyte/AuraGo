package server

import (
	"sync"
	"time"

	"aurago/internal/desktop"
)

// Desktop events for the start and the end of runs. They carry no name, command or path:
// a page reads those with GET /runs.

const (
	codeStudioRunEventType = "code_studio_run"
	// A burst goes out at once, then one event in each interval. A desktop that is slower
	// than its channel of 64 events would lose others otherwise.
	codeStudioRunEventBurst    = 8
	codeStudioRunEventInterval = 100 * time.Millisecond
	codeStudioRunEventsWaiting = 32
)

type codeStudioRunEvent struct {
	Workspace  string `json:"workspace"`
	ID         string `json:"id"`
	Kind       string `json:"kind"`
	State      string `json:"state"`
	ExitCode   *int   `json:"exit_code"`
	ReasonCode string `json:"reason_code"`
}

// codeStudioRunEvents sends events in the order of their runs and limits their number. A
// run that ends before its start was sent has only the event of its end. When too many
// wait, the oldest go: the last event is always sent, so a page that then reads the list
// of runs knows how all of them ended.
type codeStudioRunEvents struct {
	send func(codeStudioRunEvent)

	mu      sync.Mutex
	waiting []codeStudioRunEvent
	timer   *time.Timer // set while events wait; only its function sends
	paid    time.Time   // until when the sent events have used up the pace
	closed  bool
}

func (e *codeStudioRunEvents) note(run codeStudioRun) {
	event := codeStudioRunEvent{Workspace: run.Workspace, ID: run.ID, Kind: run.Kind, State: run.State, ExitCode: run.ExitCode, ReasonCode: run.ReasonCode}
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.closed {
		return
	}
	for i := range e.waiting {
		if e.waiting[i].ID == event.ID {
			e.waiting[i] = event
			return
		}
	}
	if e.waiting = append(e.waiting, event); len(e.waiting) > codeStudioRunEventsWaiting {
		e.waiting = e.waiting[1:]
	}
	if e.timer == nil {
		e.timer = time.AfterFunc(0, e.pass)
	}
}

// pass sends what may go now and comes back for the rest.
func (e *codeStudioRunEvents) pass() {
	for {
		e.mu.Lock()
		if e.closed || len(e.waiting) == 0 {
			e.timer = nil
			e.mu.Unlock()
			return
		}
		now := time.Now()
		if e.paid.Before(now) {
			e.paid = now
		}
		if wait := e.paid.Sub(now) - (codeStudioRunEventBurst-1)*codeStudioRunEventInterval; wait > 0 {
			e.timer = time.AfterFunc(wait, e.pass)
			e.mu.Unlock()
			return
		}
		e.paid = e.paid.Add(codeStudioRunEventInterval)
		event := e.waiting[0]
		e.waiting = e.waiting[1:]
		e.mu.Unlock()
		e.send(event)
	}
}

func (e *codeStudioRunEvents) close() {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.closed, e.waiting = true, nil
	if e.timer != nil {
		e.timer.Stop()
	}
}

func (s *Server) sendCodeStudioRunEvent(event codeStudioRunEvent) {
	s.DesktopMu.Lock()
	hub := s.DesktopHub
	s.DesktopMu.Unlock()
	broadcastDesktopEvent(s, hub, desktop.Event{Type: codeStudioRunEventType, Payload: event, CreatedAt: time.Now().UTC()})
}
