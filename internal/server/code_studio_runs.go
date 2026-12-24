package server

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"sync"
	"time"
)

// Run service of Code Studio: it starts programs, tests and tasks of a workspace, keeps
// their output and ends them with everything they started. The interface and the shutdown
// are in code_studio_run_service.go, the life of one run in code_studio_runs_life.go, the
// routes in code_studio_runs_http.go and code_studio_runs_ws.go, the events for the desktop
// in code_studio_runs_events.go.

const (
	codeStudioRunsPerWorkspace = 8
	codeStudioRunsActive       = 16
	codeStudioRunsKept         = 32
	codeStudioRunsKeptFor      = time.Hour
	codeStudioRunMaxTime       = 12 * time.Hour
	codeStudioRunStartWait     = 30 * time.Second
	codeStudioRunUnfinishedMax = 32
)

// codeStudioRuns is the registry of one server. It lives in memory only.
type codeStudioRuns struct {
	server *Server
	logger *slog.Logger
	events codeStudioRunEvents

	mu      sync.Mutex
	closing bool
	entries map[string]*codeStudioRunEntry
	expiry  *time.Timer // next removal of a finished run

	leftoverMu sync.Mutex // never held while a workspace is asked for something
	swept      map[string]bool
	unfinished []codeStudioUnfinishedRun
	cleaning   map[string]chan struct{} // by workspace, closed when the cleanup is over
}

// codeStudioUnfinishedRun is a group nobody could end, for example because the
// connection was lost. The next start in its workspace tries again.
type codeStudioUnfinishedRun struct{ workspace, tag string }

var _ codeStudioRunService = (*codeStudioRuns)(nil)

// newCodeStudioRunService creates the run service of s.
func newCodeStudioRunService(s *Server) codeStudioRunService {
	logger := slog.Default()
	if s.Logger != nil {
		logger = s.Logger
	}
	return &codeStudioRuns{server: s, logger: logger, events: codeStudioRunEvents{send: s.sendCodeStudioRunEvent}, entries: map[string]*codeStudioRunEntry{}, swept: map[string]bool{},
		cleaning: map[string]chan struct{}{}}
}

// beginCodeStudioProcesses admits processes that outlive their request. The context ends
// when the desktop becomes read-only, the desktop or Code Studio is switched off, at
// shutdown, after limit, and for the container also when Docker is revoked; a logout does
// not end it. Until done, the container has no idle stop. The
// caller ends its processes with a context of its own and calls done last. The error is a
// codeStudioRemoteError.
func (s *Server) beginCodeStudioProcesses(b codeStudioBackend, limit time.Duration) (ctx context.Context, done func(), err error) {
	ctx, cancel, err := s.beginBackgroundRun(withCodeStudioWork(s.backgroundContext()), limit)
	if err != nil {
		refusal := &codeStudioRemoteError{Status: http.StatusForbidden, Code: err.Error(), Message: "The desktop does not allow this action.", Err: err}
		if errors.Is(err, context.Canceled) {
			refusal.Status, refusal.Code, refusal.Message = http.StatusServiceUnavailable, "shutting_down", "The server is shutting down."
		}
		return nil, nil, refusal
	}
	// After the admission, which ends when Code Studio is switched off from here on.
	if err := s.codeStudioOn(); err != nil {
		cancel()
		return nil, nil, err
	}
	holder, ok := b.(interface {
		holdProcesses(context.Context) (context.Context, func(), error)
	})
	if !ok {
		return ctx, cancel, nil
	}
	held, release, err := holder.holdProcesses(ctx)
	if err != nil {
		cancel()
		return nil, nil, err
	}
	return held, func() { release(); cancel() }, nil
}

// Start returns a run in the state failed, without an error, when the request was in
// order but the workspace did not start the program. An error means that there is no run.
func (s *codeStudioRuns) Start(ctx context.Context, b codeStudioBackend, spec codeStudioRunSpec) (codeStudioRun, error) {
	spec, err := checkCodeStudioRunSpec(spec)
	if err != nil {
		return codeStudioRun{}, err
	}
	processes, err := codeStudioProcessesOf(b)
	if err != nil {
		return codeStudioRun{}, err
	}
	tag, err := newCodeStudioProcessTag(codeStudioProcessRun)
	if err != nil {
		return codeStudioRun{}, err
	}
	runCtx, done, err := s.server.beginCodeStudioProcesses(b, codeStudioRunMaxTime)
	if err != nil {
		return codeStudioRun{}, err
	}
	runCtx, cancel := context.WithCancel(runCtx)
	release := func() { cancel(); done() }
	names, env := codeStudioRunEnvironment(spec.Env)
	entry := newCodeStudioRunEntry(tag, b.Info().ID, spec, names, cancel)
	if err := s.reserve(entry); err != nil {
		release()
		return codeStudioRun{}, err
	}

	startCtx, stopStart := context.WithTimeout(ctx, codeStudioRunStartWait)
	defer stopStart()
	defer context.AfterFunc(runCtx, stopStart)()
	s.clearLeftovers(startCtx, processes, entry.workspace)
	process, err := processes.StartManaged(startCtx, codeStudioProcessSpec{Argv: codeStudioRunArgv(spec), Cwd: spec.Cwd, Env: env,
		TTY: entry.pty, Cols: spec.Cols, Rows: spec.Rows, Tag: entry.tag})
	if err != nil {
		return s.startFailed(runCtx, entry, processes, release, err)
	}
	entry.show()
	s.logger.Info("Code Studio run started", "run", entry.id, "workspace", entry.workspace, "kind", spec.Kind)
	s.events.note(entry.snapshot())
	go s.supervise(runCtx, release, entry, processes, process)
	return entry.snapshot(), nil
}

// reserve takes a place for entry before anything starts, so that starts at the same
// time respect the limits.
func (s *codeStudioRuns) reserve(entry *codeStudioRunEntry) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closing {
		return &codeStudioRemoteError{Status: http.StatusServiceUnavailable, Code: "shutting_down", Message: "The server is shutting down."}
	}
	active, here := 0, 0
	for _, other := range s.entries {
		if !other.finished() {
			active++
			if other.workspace == entry.workspace {
				here++
			}
		}
	}
	if here >= codeStudioRunsPerWorkspace || active >= codeStudioRunsActive {
		return &codeStudioRemoteError{Status: http.StatusTooManyRequests, Code: "run_limit",
			Message: "Too many programs are running. Stop one and try again."}
	}
	s.entries[entry.id] = entry
	return nil
}

// startFailed cleans up after a refused or interrupted start.
func (s *codeStudioRuns) startFailed(runCtx context.Context, entry *codeStudioRunEntry, processes codeStudioProcessBackend, release func(), cause error) (codeStudioRun, error) {
	var coded *codeStudioRemoteError
	if !errors.As(cause, &coded) {
		coded = &codeStudioRemoteError{Status: http.StatusConflict, Code: codeStudioCodeStartRefused,
			Message: "The workspace could not start the program.", Err: &codeStudioStartRefusal{Err: cause}}
	}
	switch coded.Code {
	case codeStudioCodeStartRefused, codeStudioCodeStartTimeout, codeStudioCodeCanceled, codeStudioCodeConnectionLost:
		// The program may run even though the answer never came, or start a moment after
		// this end. The next start looks once more.
		_, _ = s.endGroup(processes, entry.tag, 1)
		s.keepUnfinished(entry)
	}
	s.logger.Warn("Code Studio run did not start", "run", entry.id, "workspace", entry.workspace, "code", coded.Code, "error", coded.Err)
	if runCtx.Err() != nil {
		coded = &codeStudioRemoteError{Status: http.StatusForbidden, Code: codeStudioRunCauseRevoked,
			Message: "The settings were changed while the program started.", Err: cause}
		if s.endCause(runCtx) == codeStudioRunCauseShutdown {
			coded.Status, coded.Code, coded.Message = http.StatusServiceUnavailable, "shutting_down", "The server is shutting down."
		}
	} else if refusal := (*codeStudioStartRefusal)(nil); errors.As(coded, &refusal) {
		if refusal.Detail != "" {
			entry.output.append([]byte(refusal.Detail))
		}
		entry.show()
		s.finish(entry, release, codeStudioRunFinal{State: codeStudioRunFailed, ReasonCode: coded.Code, Reason: coded.Message})
		return entry.snapshot(), nil
	}
	s.mu.Lock()
	delete(s.entries, entry.id)
	s.mu.Unlock()
	release()
	close(entry.done)
	return codeStudioRun{}, coded
}

// clearLeftovers ends what an earlier AuraGo process left in the container, once per
// container, and groups of this one that could not be ended before. An SSH host is not
// swept: another AuraGo may use the same account. Other starts in the workspace wait.
func (s *codeStudioRuns) clearLeftovers(ctx context.Context, processes codeStudioProcessBackend, workspace string) {
	finished := make(chan struct{})
	for {
		s.leftoverMu.Lock()
		other := s.cleaning[workspace]
		if other == nil {
			s.cleaning[workspace] = finished
		}
		s.leftoverMu.Unlock()
		if other == nil {
			break
		}
		select {
		case <-other:
		case <-ctx.Done():
			return
		}
	}
	local, _ := processes.(*codeStudioLocalBackend)
	s.leftoverMu.Lock()
	sweep := local != nil && !s.swept[local.containerID]
	var groups []codeStudioUnfinishedRun
	s.unfinished = slices.DeleteFunc(s.unfinished, func(group codeStudioUnfinishedRun) bool {
		if group.workspace == workspace {
			groups = append(groups, group)
		}
		return group.workspace == workspace
	})
	s.leftoverMu.Unlock()

	if sweep {
		left, err := local.sweepProcesses(ctx)
		if err != nil || left > 0 {
			s.logger.Warn("Processes of an earlier AuraGo run could not be ended", "left", left, "error", err)
		}
		sweep = err != nil
	}
	for len(groups) > 0 {
		if _, err := processes.EndManaged(ctx, groups[0].tag); err != nil {
			break
		}
		groups = groups[1:]
	}

	s.leftoverMu.Lock()
	defer s.leftoverMu.Unlock()
	if local != nil {
		s.swept[local.containerID] = !sweep
	}
	s.keepUnfinishedLocked(groups...)
	delete(s.cleaning, workspace)
	close(finished)
}

func (s *codeStudioRuns) keepUnfinished(entry *codeStudioRunEntry) {
	s.leftoverMu.Lock()
	defer s.leftoverMu.Unlock()
	s.keepUnfinishedLocked(codeStudioUnfinishedRun{workspace: entry.workspace, tag: entry.tag})
}

// keepUnfinishedLocked drops the oldest groups when there are too many.
func (s *codeStudioRuns) keepUnfinishedLocked(groups ...codeStudioUnfinishedRun) {
	s.unfinished = append(s.unfinished, groups...)
	if over := len(s.unfinished) - codeStudioRunUnfinishedMax; over > 0 {
		s.unfinished = slices.Delete(s.unfinished, 0, over)
	}
}

// endGroup ends all processes of a tag. An error is tried again, processes that survived
// are not: the script has already used KILL.
func (s *codeStudioRuns) endGroup(processes codeStudioProcessBackend, tag string, tries int) (left int, err error) {
	for try := 1; ; try++ {
		ctx, cancel := context.WithTimeout(context.Background(), codeStudioEndGroupTimeout)
		left, err = processes.EndManaged(ctx, tag)
		cancel()
		if err == nil || try >= tries {
			return left, err
		}
		time.Sleep(time.Duration(try) * 500 * time.Millisecond)
	}
}

// List returns the runs of a workspace, the newest first.
func (s *codeStudioRuns) List(workspace string) []codeStudioRun {
	runs := []codeStudioRun{}
	s.mu.Lock()
	s.pruneLocked(time.Now())
	for _, entry := range s.entries {
		if entry.workspace == workspace && entry.shown() {
			runs = append(runs, entry.snapshot())
		}
	}
	s.mu.Unlock()
	slices.SortFunc(runs, func(a, b codeStudioRun) int { return b.StartedAt.Compare(a.StartedAt) })
	return runs
}

func (s *codeStudioRuns) find(workspace, id string) (*codeStudioRunEntry, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if entry := s.entries[id]; entry != nil && entry.workspace == workspace && entry.shown() {
		return entry, nil
	}
	return nil, &codeStudioRemoteError{Status: http.StatusNotFound, Code: "run_not_found", Message: "This run no longer exists."}
}

// Stop asks for the end of a run and returns at once; the stream reports the result. A
// finished run stays as it is.
func (s *codeStudioRuns) Stop(workspace, id string) (codeStudioRun, error) {
	entry, err := s.find(workspace, id)
	if err != nil {
		return codeStudioRun{}, err
	}
	entry.requestStop()
	return entry.snapshot(), nil
}

// Forget removes a finished run and its output.
func (s *codeStudioRuns) Forget(workspace, id string) error {
	entry, err := s.find(workspace, id)
	if err != nil {
		return err
	}
	if !entry.finished() {
		return &codeStudioRemoteError{Status: http.StatusConflict, Code: "run_active", Message: "This program is still running. Stop it first."}
	}
	s.mu.Lock()
	delete(s.entries, id)
	s.mu.Unlock()
	return nil
}

// pruneLocked removes finished runs that are too old or too many and plans its next call.
func (s *codeStudioRuns) pruneLocked(now time.Time) {
	type ended struct {
		id string
		at time.Time
	}
	var finished []ended
	for id, entry := range s.entries {
		if entry.finished() {
			finished = append(finished, ended{id, *entry.snapshot().EndedAt})
		}
	}
	slices.SortFunc(finished, func(a, b ended) int { return b.at.Compare(a.at) })
	kept := 0
	for _, run := range finished {
		if kept == codeStudioRunsKept || now.Sub(run.at) >= codeStudioRunsKeptFor {
			delete(s.entries, run.id)
			continue
		}
		kept++
	}
	if s.expiry != nil {
		s.expiry.Stop()
		s.expiry = nil
	}
	if kept > 0 && !s.closing {
		s.expiry = time.AfterFunc(finished[kept-1].at.Add(codeStudioRunsKeptFor).Sub(now), func() {
			s.mu.Lock()
			defer s.mu.Unlock()
			s.pruneLocked(time.Now())
		})
	}
}

func (s *codeStudioRuns) Shutdown(ctx context.Context) error {
	defer s.events.close()
	s.mu.Lock()
	s.closing = true
	if s.expiry != nil {
		s.expiry.Stop()
		s.expiry = nil
	}
	var active []*codeStudioRunEntry
	for _, entry := range s.entries {
		if !entry.finished() {
			active = append(active, entry)
		}
	}
	s.mu.Unlock()
	for _, entry := range active {
		entry.cancel()
	}
	for i, entry := range active {
		select {
		case <-entry.done:
		case <-ctx.Done():
			return fmt.Errorf("%d of %d runs had not ended: %w", len(active)-i, len(active), ctx.Err())
		}
	}
	return nil
}
