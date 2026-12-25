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

	leftoverMu sync.Mutex      // never held while a workspace is asked for something
	swept      map[string]bool // containers whose sweep is or was in the list
	unfinished []*codeStudioUnfinishedRun
	cleaning   map[string]chan struct{} // by workspace, closed when the cleanup is over
}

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
	ctx, cancel, err := s.beginCodeStudioWork(desktopExecute, limit)
	if err != nil {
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
	for {
		run, same, err := s.start(ctx, b, spec)
		if same == nil {
			return run, err
		}
		// The same request once more. The first one can still end without a run, for example
		// because its connection is gone. Then this one starts the program.
		select {
		case <-same.visible:
		case <-same.done:
		case <-ctx.Done():
			return codeStudioRun{}, codeStudioCanceledStart(ctx)
		}
		if same.shown() {
			return same.snapshot(), nil
		}
	}
}

// start starts spec, unless its request has a run already: that is same.
func (s *codeStudioRuns) start(ctx context.Context, b codeStudioBackend, spec codeStudioRunSpec) (run codeStudioRun, same *codeStudioRunEntry, err error) {
	processes, err := codeStudioProcessesOf(b)
	if err != nil {
		return codeStudioRun{}, nil, err
	}
	tag, err := newCodeStudioProcessTag(codeStudioProcessRun)
	if err != nil {
		return codeStudioRun{}, nil, err
	}
	runCtx, done, err := s.server.beginCodeStudioProcesses(b, codeStudioRunMaxTime)
	if err != nil {
		return codeStudioRun{}, nil, err
	}
	runCtx, cancel := context.WithCancel(runCtx)
	release := func() { cancel(); done() }
	names, env := codeStudioRunEnvironment(spec.Env)
	entry := newCodeStudioRunEntry(tag, b.Info().ID, spec, names, cancel)
	entry.processes = processes
	if same, err := s.reserve(entry); same != nil || err != nil {
		release()
		return codeStudioRun{}, same, err
	}

	startCtx, stopStart := context.WithTimeout(ctx, codeStudioRunStartWait)
	defer stopStart()
	defer context.AfterFunc(runCtx, stopStart)()
	s.clearLeftovers(startCtx, processes, entry.workspace)
	process, err := processes.StartManaged(startCtx, codeStudioProcessSpec{Argv: codeStudioRunArgv(spec), Cwd: spec.Cwd, Env: env,
		TTY: entry.pty, Cols: spec.Cols, Rows: spec.Rows, Tag: entry.tag})
	if err != nil {
		run, err := s.startFailed(runCtx, entry, processes, release, err)
		return run, nil, err
	}
	entry.show()
	s.logger.Info("Code Studio run started", "run", entry.id, "workspace", entry.workspace, "kind", spec.Kind)
	s.events.note(entry.snapshot())
	go s.supervise(runCtx, release, entry, processes, process)
	return entry.snapshot(), nil, nil
}

// reserve takes a place for entry before anything starts, so that starts at the same
// time respect the limits. same is the run its request has already.
func (s *codeStudioRuns) reserve(entry *codeStudioRunEntry) (same *codeStudioRunEntry, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closing {
		return nil, &codeStudioRemoteError{Status: http.StatusServiceUnavailable, Code: "shutting_down", Message: "The server is shutting down."}
	}
	active, here := 0, 0
	for _, other := range s.entries {
		if entry.request != "" && other.request == entry.request && other.workspace == entry.workspace {
			return other, nil
		}
		if !other.finished() {
			active++
			if other.workspace == entry.workspace {
				here++
			}
		}
	}
	if here >= codeStudioRunsPerWorkspace || active >= codeStudioRunsActive {
		return nil, &codeStudioRemoteError{Status: http.StatusTooManyRequests, Code: "run_limit",
			Message: "Too many programs are running. Stop one and try again."}
	}
	s.entries[entry.id] = entry
	return nil, nil
}

// startFailed cleans up after a refused or interrupted start.
func (s *codeStudioRuns) startFailed(runCtx context.Context, entry *codeStudioRunEntry, processes codeStudioProcessBackend, release func(), cause error) (codeStudioRun, error) {
	var coded *codeStudioRemoteError
	if !errors.As(cause, &coded) {
		coded = &codeStudioRemoteError{Status: http.StatusConflict, Code: codeStudioCodeStartRefused,
			Message: "The workspace could not start the program.", Err: &codeStudioStartRefusal{Err: cause}}
	}
	var end codeStudioRunEnd
	if codeStudioMayRun(cause) {
		// It can also start a moment after this end. The next start looks once more.
		end.left, end.failed = s.endGroup(processes, entry.tag, 1)
		end.unsure = true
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
		end.refused = &codeStudioRunFinal{State: codeStudioRunFailed, ReasonCode: coded.Code, Reason: coded.Message}
		s.finish(entry, release, end)
		return entry.snapshot(), nil
	}
	if end.open() {
		s.keepUnfinished(entry, end)
	}
	s.mu.Lock()
	delete(s.entries, entry.id)
	s.mu.Unlock()
	release()
	close(entry.done)
	return codeStudioRun{}, coded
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

// Stop asks for the end of a run and returns at once; the stream reports the result. With a
// finished run it is the end of what is left of it.
func (s *codeStudioRuns) Stop(workspace, id string) (codeStudioRun, error) {
	entry, err := s.find(workspace, id)
	if err != nil {
		return codeStudioRun{}, err
	}
	if entry.finished() {
		s.endRest(entry)
	} else {
		entry.requestStop()
	}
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

// pruneLocked removes finished runs that are too old or too many and plans its next call. A
// run of which something is still running stays, so that the user can see it.
func (s *codeStudioRuns) pruneLocked(now time.Time) {
	type ended struct {
		id string
		at time.Time
	}
	var finished []ended
	survivors := s.withSurvivors()
	for id, entry := range s.entries {
		if entry.finished() && !survivors[entry] {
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
