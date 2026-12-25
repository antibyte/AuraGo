package server

import (
	"context"
	"net/http"
	"sync"
	"time"
)

// Seam between the server and the run service. The service itself lives in
// code_studio_runs*.go; cloning starts its runs through the same interface.

// codeStudioRunShutdownWait bounds the end of all runs at server shutdown, in total.
const codeStudioRunShutdownWait = 5 * time.Second

// codeStudioRunSpec is the body of POST /api/code-studio/runs. Exactly one of Command
// (run by /bin/sh -c) and Argv is set.
type codeStudioRunSpec struct {
	Name    string            `json:"name"`
	Kind    string            `json:"kind"` // run, task, test or clone
	Command string            `json:"command,omitempty"`
	Argv    []string          `json:"argv,omitempty"`
	Cwd     string            `json:"cwd"`
	Env     map[string]string `json:"env,omitempty"`
	Cols    int               `json:"cols,omitempty"`
	Rows    int               `json:"rows,omitempty"`
	// Entry is a mark of the page, which gets it back with the run. It has no meaning here
	// and is not logged.
	Entry string `json:"entry,omitempty"`
	// Request is the name the page gives to one start. The same name in the same workspace
	// gives the same run: a browser sends a request again when the connection broke off.
	Request string `json:"request,omitempty"`
	// Dir is the new folder of a clone, relative to the workspace.
	Dir string `json:"-"`
	// OnExit is called once with the final state, outside the locks of the service. For a
	// run that failed to start this happens before Start returns.
	OnExit func(codeStudioRun) `json:"-"`
	// Settle is called once when nothing runs any longer, with the end of the output and
	// before the workspace is released and the final state is set. It returns the final
	// state, so that it can explain it and clean up. Other runs do not wait for it.
	Settle func(final codeStudioRunFinal, output []byte) codeStudioRunFinal `json:"-"`
}

// codeStudioRun is a run as the page sees it. ID is the nonce of its process tag.
type codeStudioRun struct {
	ID        string   `json:"id"`
	Workspace string   `json:"workspace"`
	Name      string   `json:"name"`
	Kind      string   `json:"kind"`
	Command   string   `json:"command"`
	Argv      []string `json:"argv"`
	Cwd       string   `json:"cwd"`
	Entry     string   `json:"entry"`
	Request   string   `json:"request,omitempty"`
	Dir       string   `json:"dir,omitempty"` // of a clone, relative to the workspace
	EnvNames  []string `json:"env_names"`     // values are never returned
	PTY       bool     `json:"pty"`
	State     string   `json:"state"`     // running, exited, stopped, lost or failed
	ExitCode  *int     `json:"exit_code"` // null while running and when unknown
	Reason    string   `json:"reason,omitempty"`
	// ReasonCode is stable; Reason is its English text.
	ReasonCode string `json:"reason_code,omitempty"`
	// Left is what is still running of a program that has ended or was to end.
	Left codeStudioRunRest `json:"left,omitzero"`
	// Stopping is set from the request to stop until the run has ended or the stop failed.
	// With a run that has ended it is the end of what is left.
	Stopping  bool       `json:"stopping,omitempty"`
	StartedAt time.Time  `json:"started_at"`
	EndedAt   *time.Time `json:"ended_at"`
	Bytes     int64      `json:"bytes"`
}

// codeStudioRunRest is what is left of a run.
type codeStudioRunRest struct {
	codeStudioLeft
	// CanEnd: the run has ended, and a stop tries once more to end the rest of it.
	CanEnd bool `json:"can_end,omitempty"`
}

type codeStudioRunService interface {
	// Start starts spec in the workspace of b. ctx bounds the start only; the run ends
	// by itself, by a stop, by a revoked permission or at shutdown. A program the workspace
	// refuses to start is a run in the state failed; an error means that there is no run.
	Start(ctx context.Context, b codeStudioBackend, spec codeStudioRunSpec) (codeStudioRun, error)
	// Shutdown ends all runs in parallel, refuses new ones and returns when they are
	// gone or ctx ends.
	Shutdown(ctx context.Context) error
}

// codeStudioRunSlot holds the run service of one server. It stays empty until the
// first use and refuses to open again after the shutdown.
type codeStudioRunSlot struct {
	mu      sync.Mutex
	service codeStudioRunService
	closed  bool
}

// openCodeStudioRuns returns the run service and creates it on first use. The error is
// a codeStudioRemoteError for the response.
func (s *Server) openCodeStudioRuns() (codeStudioRunService, error) {
	return s.codeStudioRuns.open(func() codeStudioRunService { return newCodeStudioRunService(s) })
}

func (slot *codeStudioRunSlot) open(create func() codeStudioRunService) (codeStudioRunService, error) {
	slot.mu.Lock()
	defer slot.mu.Unlock()
	if slot.closed {
		return nil, &codeStudioRemoteError{Status: http.StatusServiceUnavailable, Code: "shutting_down",
			Message: "The server is shutting down."}
	}
	if slot.service == nil {
		slot.service = create()
	}
	if slot.service == nil {
		return nil, &codeStudioRemoteError{Status: http.StatusNotImplemented, Code: codeStudioCodeNotAvailable,
			Message: "Runs are not available.", Err: errCodeStudioUnsupported}
	}
	return slot.service, nil
}

// shutdownCodeStudioRuns ends all runs and returns after wait at the latest, even if
// the service does not.
func (s *Server) shutdownCodeStudioRuns(wait time.Duration) {
	slot := &s.codeStudioRuns
	slot.mu.Lock()
	service := slot.service
	slot.service, slot.closed = nil, true
	slot.mu.Unlock()
	if service == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), wait)
	defer cancel()
	ended := make(chan error, 1)
	go func() { ended <- service.Shutdown(ctx) }()
	var err error
	select {
	case err = <-ended:
	case <-ctx.Done():
		err = ctx.Err()
	}
	if err != nil && s.Logger != nil {
		s.Logger.Warn("Code Studio runs did not end cleanly", "error", err)
	}
}
