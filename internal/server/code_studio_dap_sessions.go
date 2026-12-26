package server

import (
	"context"
	"maps"
	"net/http"
	"slices"
	"sync"
	"time"
)

const (
	codeStudioDAPPerWorkspace = 2
	codeStudioDAPActive       = 4
	codeStudioDAPProcesses    = 8 // of one program, each with the debugger attached
	codeStudioDAPUnfinished   = 32
)

// codeStudioDAPSessions knows the debug sessions of one server. The zero value is ready. mu is
// shared by all of them, so nobody waits for anything while holding it.
type codeStudioDAPSessions struct {
	mu       sync.Mutex
	closed   bool
	sessions map[string]*codeStudioDAPSession // by ID, until nothing of them is left
	links    map[string]*codeStudioDAPLink    // open sockets by session, those of child processes too
	changed  chan struct{}                    // closed when a session has ended

	swept      map[string]bool // containers that were cleared of an earlier AuraGo process
	unfinished []codeStudioDAPGroup
}

// codeStudioDAPGroup is a group of processes nobody could end, for example because the
// connection was lost. Each session in its workspace tries again, until nothing is left.
type codeStudioDAPGroup struct{ workspace, tag, leavings string }

var errCodeStudioDAPOpen = &codeStudioRemoteError{Status: http.StatusConflict, Code: "debugger_session_open", Message: "This debug session is already open."}

func codeStudioDAPLimit(code, message string) error {
	return &codeStudioRemoteError{Status: http.StatusTooManyRequests, Code: code, Message: message}
}

// reserve takes a place before anything starts. A page that was loaded again comes back while
// its last session still ends its program; that place is worth waiting for.
func (d *codeStudioDAPSessions) reserve(ctx context.Context, session *codeStudioDAPSession) error {
	for {
		ended, err := d.tryReserve(session)
		if ended == nil {
			return err
		}
		select {
		case <-ended:
		case <-ctx.Done():
			return err
		}
	}
}

// tryReserve returns with its error a channel if a place is about to become free.
func (d *codeStudioDAPSessions) tryReserve(session *codeStudioDAPSession) (ended <-chan struct{}, err error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.closed {
		return nil, codeStudioDAPShutdown
	}
	here, leaving, leavingHere := 0, 0, 0
	for _, other := range d.sessions {
		if other.leaving {
			leaving++
		}
		if other.workspace == session.workspace {
			here++
			if other.leaving {
				leavingHere++
			}
		}
	}
	twin, link := d.sessions[session.id], d.links[session.id]
	wait := false
	switch {
	case twin != nil:
		wait, err = twin.leaving, errCodeStudioDAPOpen
	case link != nil:
		wait, err = link.session.leaving, errCodeStudioDAPOpen
	case here >= codeStudioDAPPerWorkspace:
		wait, err = leavingHere > 0, codeStudioDAPLimit("debugger_limit", "Two programs are being debugged in this workspace. End one and try again.")
	case len(d.sessions) >= codeStudioDAPActive:
		wait, err = leaving > 0, codeStudioDAPLimit("debugger_limit", "Four programs are being debugged. End one and try again.")
	default:
		if d.sessions == nil {
			d.sessions, d.links = map[string]*codeStudioDAPSession{}, map[string]*codeStudioDAPLink{}
		}
		d.sessions[session.id] = session
		return nil, nil
	}
	if !wait {
		return nil, err
	}
	if d.changed == nil {
		d.changed = make(chan struct{})
	}
	return d.changed, err
}

// open makes the page of the program known to those of its processes.
func (d *codeStudioDAPSessions) open(link *codeStudioDAPLink) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.links[link.id] = link
}

// leave tells that session is ending: no process joins it, and its place becomes free.
func (d *codeStudioDAPSessions) leave(session *codeStudioDAPSession) {
	d.mu.Lock()
	defer d.mu.Unlock()
	session.leaving = true
}

// release gives the place of session back.
func (d *codeStudioDAPSessions) release(session *codeStudioDAPSession) {
	d.mu.Lock()
	defer d.mu.Unlock()
	delete(d.sessions, session.id)
	maps.DeleteFunc(d.links, func(_ string, link *codeStudioDAPLink) bool { return link.session == session })
	if d.changed != nil {
		close(d.changed)
		d.changed = nil
	}
	close(session.done)
}

// reachable reports whether a request with access may know of session. The ID is no secret of
// the workspace, but whoever has it can take the place of the session between its end and a new
// start, and Delve names a file after it.
func (session *codeStudioDAPSession) reachable(workspace string, access *codeStudioAccess) bool {
	return !session.leaving && session.ctx.Err() == nil && session.workspace == workspace && session.access.sameLogin(access)
}

// find returns the session of a program that is being debugged, nil if there is none for this
// workspace and login. Nobody hears which of the three was wrong.
func (d *codeStudioDAPSessions) find(id, workspace string, access *codeStudioAccess) *codeStudioDAPSession {
	d.mu.Lock()
	defer d.mu.Unlock()
	if session := d.sessions[id]; session != nil && session.reachable(workspace, access) {
		return session
	}
	return nil
}

// byTag returns the IDs of the sessions that access may know of by the tag of their processes.
// All processes of a program have that of its first session.
func (d *codeStudioDAPSessions) byTag(workspace string, access *codeStudioAccess) map[string]string {
	d.mu.Lock()
	defer d.mu.Unlock()
	ids := map[string]string{}
	for id, session := range d.sessions {
		if session.reachable(workspace, access) {
			ids[session.tag] = id
		}
	}
	return ids
}

// clearLeftovers ends what an earlier AuraGo process left in the container, once per
// container, and groups of this one that could not be ended before. It may take as long as
// the workspace needs to answer; no session waits for it. The page hears of what is still
// running, for example with a port the program needs.
func (d *codeStudioDAPSessions) clearLeftovers(session *codeStudioDAPSession) {
	ctx, cancel := context.WithTimeout(session.ctx, codeStudioDAPStartWait)
	defer cancel()
	local, isLocal := session.processes.(*codeStudioLocalBackend)
	var groups []codeStudioDAPGroup
	d.mu.Lock()
	sweep := isLocal && !d.swept[local.containerID]
	if sweep {
		if d.swept == nil {
			d.swept = map[string]bool{}
		}
		d.swept[local.containerID] = true
	}
	d.unfinished = slices.DeleteFunc(d.unfinished, func(group codeStudioDAPGroup) bool {
		if group.workspace != session.workspace {
			return false
		}
		groups = append(groups, group)
		return true
	})
	d.mu.Unlock()
	var running codeStudioLeft
	if sweep {
		left, err := local.sweepProcesses(ctx)
		if err != nil || left.Count > 0 {
			session.logger.Warn("Processes of an earlier AuraGo process could not be ended", "left", left.Count, "why", left.Why, "error", err)
			d.mu.Lock()
			delete(d.swept, local.containerID)
			d.mu.Unlock()
		}
		running = left
	}
	for _, group := range groups {
		left, err := session.endGroup(ctx, group.tag)
		if err == nil {
			session.tidy(ctx, group)
		}
		if err != nil || left.Count > 0 {
			session.logger.Warn("The processes of an earlier Code Studio debugger could still not be ended", "left", left.Count, "why", left.Why, "error", err)
			d.keepUnfinished(group)
		}
		running = running.and(left)
	}
	if running.Count > 0 {
		session.notices <- codeStudioDAPNotice("debugger_leftovers", running.text("an earlier program"), "")
	}
}

func (d *codeStudioDAPSessions) keepUnfinished(group codeStudioDAPGroup) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if len(d.unfinished) >= codeStudioDAPUnfinished {
		d.unfinished = slices.Delete(d.unfinished, 0, 1)
	}
	d.unfinished = append(d.unfinished, group)
}

// shutdownCodeStudioDebuggers ends all debug sessions with their programs, refuses new ones and
// returns after wait at the latest.
func (s *Server) shutdownCodeStudioDebuggers(wait time.Duration) {
	d := &s.codeStudioDebug
	var open []*codeStudioDAPSession
	d.mu.Lock()
	d.closed = true
	for _, session := range d.sessions {
		open = append(open, session)
	}
	d.mu.Unlock()
	for _, session := range open {
		session.cancel(codeStudioDAPShutdown)
	}
	timer := time.NewTimer(wait)
	defer timer.Stop()
	for _, session := range open {
		select {
		case <-session.done:
		case <-timer.C:
			session.logger.Warn("Code Studio debug sessions did not end in time", "sessions", len(open))
			return
		}
	}
}
