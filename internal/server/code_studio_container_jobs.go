package server

import (
	"context"
	"errors"
	"net/http"
	"sync"
	"time"

	"aurago/internal/desktop"
)

// Creating, replacing and renewing the container of the local workspace takes minutes when
// an image has to come first. Each of them is a job that outlives its request. One runs at
// a time, and GET /status shows the last one of each kind.

// codeStudioContainerJobTime bounds the download of the image, which has several gigabytes.
const codeStudioContainerJobTime = 30 * time.Minute

const (
	codeStudioJobDone   = "done"
	codeStudioJobFailed = "failed"
)

type codeStudioJobKind int

const (
	codeStudioJobUpdate codeStudioJobKind = iota // POST /container/update
	codeStudioJobStart                           // POST /start
)

// codeStudioContainerJob is a running or finished job as the page sees it. While it runs,
// State is one of the phases of internal/desktop.
type codeStudioContainerJob struct {
	State string `json:"state"`
	// Code says why a job failed, and Reason narrows it down.
	Code   string `json:"code,omitempty"`
	Reason string `json:"reason,omitempty"`
	// MessageCode says what the job has left behind, also after a failure.
	MessageCode string     `json:"message_code,omitempty"`
	StartedAt   time.Time  `json:"started_at"`
	EndedAt     *time.Time `json:"ended_at"`
}

type codeStudioContainerJobs struct {
	mu   sync.Mutex
	last [2]*codeStudioContainerJob // by kind; replaced, never changed
}

func (j *codeStudioContainerJobs) get(kind codeStudioJobKind) *codeStudioContainerJob {
	j.mu.Lock()
	defer j.mu.Unlock()
	return j.last[kind]
}

// begin returns the job that runs already, if there is one, and otherwise a new one.
func (j *codeStudioContainerJobs) begin(kind codeStudioJobKind, state string) (job *codeStudioContainerJob, running codeStudioJobKind, begun bool) {
	j.mu.Lock()
	defer j.mu.Unlock()
	for running, job := range j.last {
		if job != nil && job.EndedAt == nil {
			return job, codeStudioJobKind(running), false
		}
	}
	j.last[kind] = &codeStudioContainerJob{State: state, StartedAt: time.Now().UTC()}
	return j.last[kind], kind, true
}

func (j *codeStudioContainerJobs) change(kind codeStudioJobKind, change func(*codeStudioContainerJob)) {
	j.mu.Lock()
	defer j.mu.Unlock()
	next := *j.last[kind]
	change(&next)
	j.last[kind] = &next
}

func (j *codeStudioContainerJob) end(left string, err error) {
	now := time.Now().UTC()
	j.State, j.MessageCode, j.EndedAt = codeStudioJobDone, left, &now
	if err == nil {
		return
	}
	j.State, j.Code = codeStudioJobFailed, "container_start_failed"
	var coded *codeStudioRemoteError
	if errors.As(codeStudioContainerError(err), &coded) {
		j.Code, j.Reason = coded.Code, coded.Reason
	}
}

// localContainer returns the container of the local workspace, which r has to be about, and
// the Docker host it was prepared for.
func (h codeStudioHandlers) localContainer(r *http.Request) (container *desktop.CodeContainerService, host string, err error) {
	workspace, err := codeStudioWorkspaceID(r)
	if err != nil {
		return nil, "", err
	}
	if workspace != codeStudioLocalWorkspaceID {
		return nil, "", codeStudioProjectError(http.StatusConflict, "local_only", "Only the local workspace runs in a container of AuraGo.")
	}
	svc, _, err := h.server.getDesktopService(r.Context())
	if err != nil {
		return nil, "", codeStudioUnavailableError{err}
	}
	return svc.CodeContainer(), svc.Config().DockerHost, nil
}

// startContainerJob answers with the job that runs from now on. A second start gets the one
// that runs already: whoever opens another window waits for the same thing. Changed settings
// and the shutdown end a job as long as it has ended nothing. With the operation desktopRead
// a read-only desktop allows it.
func (s *Server) startContainerJob(kind codeStudioJobKind, state string, op desktopOperation, host string,
	work func(ctx context.Context, phase func(string)) (left string, err error)) (*codeStudioContainerJob, error) {
	allowed, cancel, err := s.beginCodeStudioWork(op, codeStudioContainerJobTime)
	if err != nil {
		return nil, err
	}
	ctx, release, err := s.admitDockerBackground(allowed, host)
	if err != nil {
		cancel()
		return nil, err
	}
	job, running, begun := s.codeStudioContainerJobs.begin(kind, state)
	if !begun {
		release()
		cancel()
		if kind == codeStudioJobStart && running == kind {
			return job, nil
		}
		return nil, codeStudioProjectError(http.StatusConflict, "container_busy", "The container is already being started or renewed.")
	}
	go func() {
		defer cancel()
		defer release()
		left, err := work(ctx, func(phase string) {
			s.codeStudioContainerJobs.change(kind, func(job *codeStudioContainerJob) { job.State = phase })
		})
		s.codeStudioContainerJobs.change(kind, func(job *codeStudioContainerJob) { job.end(left, err) })
		if s.Logger == nil {
			return
		}
		if err != nil {
			s.Logger.Warn("Code Studio container job failed", "result", left, "error", codeStudioGitScrub(err.Error()))
			return
		}
		s.Logger.Info("Code Studio container job finished", "result", left)
	}()
	return job, nil
}

// beginCodeStudioWork admits work that outlives its request. The context ends when the
// desktop becomes read-only, the desktop or Code Studio is switched off, at shutdown and
// after limit. The error is a codeStudioRemoteError.
func (s *Server) beginCodeStudioWork(op desktopOperation, limit time.Duration) (context.Context, context.CancelFunc, error) {
	ctx, cancel, err := s.beginBackgroundOperation(withCodeStudioWork(s.backgroundContext()), op, limit)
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
	return ctx, cancel, nil
}
