package server

import (
	"context"
	"errors"
	"net/http"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/codehistory"
	"aurago/internal/desktopbackup"
)

// Local history between the routes that change files and internal/codehistory. A history
// that is slow, full or broken must not be noticed when a file is saved.

const (
	// codeStudioHistorySaveWait is how long a finished save waits for its version, so that
	// the page finds it right after the answer. The version is recorded in any case.
	codeStudioHistorySaveWait = 500 * time.Millisecond
	codeStudioHistoryRetry    = time.Minute // after the store could not be opened
	// codeStudioHistoryQueued bounds the versions waiting per workspace, each up to 1 MiB.
	codeStudioHistoryQueued = 64
)

// Variables, so that the tests do not depend on the speed of the machine.
var (
	// codeStudioHistoryJobLimit bounds one change, from the moment the store is open. One
	// change can store 200 files, on a disk that is slow or busy.
	codeStudioHistoryJobLimit = 2 * time.Minute
	codeStudioHistoryReadWait = 2 * time.Second // for changes that are still being recorded
	codeStudioHistoryShutdown = 5 * time.Second
)

var (
	errCodeStudioHistoryBusy    = errors.New("too many versions are waiting to be recorded")
	errCodeStudioHistoryClosing = errors.New("the server is shutting down")
)

// codeStudioHistoryRuntime holds the store of one server and the changes on their way to
// it. The changes of a workspace run in order, on a goroutine that ends when none is left.
type codeStudioHistoryRuntime struct {
	mu      sync.Mutex
	store   *codehistory.Store
	opening chan struct{} // closed when the running attempt to open the store has ended
	openErr error
	retryAt time.Time
	closing bool                               // takes no more changes
	closed  bool                               // the store is gone
	queues  map[string][]*codeStudioHistoryJob // an entry exists while a goroutine works on it
	busy    sync.WaitGroup
	failing atomic.Bool // reported; reset by the next recorded version

	waitPause codeStudioPause // a store that hangs slows down one save, not all of them

	jobs, chores         context.Context // of the changes and of the clean-up
	stopJobs, stopChores context.CancelFunc
}

type codeStudioHistoryJob struct {
	run      func(ctx context.Context, store *codehistory.Store) error
	versions int // the room it takes in the queue; 0 for a change that is never refused
	done     chan struct{}
	err      error // valid after done
}

// codeStudioPause stops something for codeStudioHistoryRetry.
type codeStudioPause struct{ until atomic.Int64 }

func (p *codeStudioPause) start()       { p.until.Store(time.Now().Add(codeStudioHistoryRetry).UnixNano()) }
func (p *codeStudioPause) active() bool { return time.Now().UnixNano() < p.until.Load() }

// codeStudioHistoryDir is the folder of the store, which never enters a backup. It is
// empty without a data directory.
func codeStudioHistoryDir(dataDir string) string {
	if strings.TrimSpace(dataDir) == "" {
		return ""
	}
	return filepath.Join(dataDir, desktopbackup.CodeStudioDirName)
}

func codeStudioHistoryUnavailable(err error) error {
	return &codeStudioRemoteError{Status: http.StatusServiceUnavailable, Code: "history_unavailable",
		Message: "The local history is not available.", Err: err}
}

// codeStudioHistoryStore returns the store of versions and checkpoints and opens it on the
// first use. It waits no longer than ctx; opening goes on in the background. The error is
// a codeStudioRemoteError for the response.
func (s *Server) codeStudioHistoryStore(ctx context.Context) (*codehistory.Store, error) {
	rt := &s.codeStudioHistory
	rt.mu.Lock()
	// While closing, only changes that are still waiting may open it.
	if rt.store == nil && rt.opening == nil && !rt.closed && (!rt.closing || len(rt.queues) > 0) && !time.Now().Before(rt.retryAt) {
		s.openCodeStudioHistoryLocked()
	}
	opening := rt.opening
	rt.mu.Unlock()
	if opening != nil {
		select {
		case <-opening:
		case <-ctx.Done():
			return nil, codeStudioHistoryUnavailable(ctx.Err())
		}
	}
	rt.mu.Lock()
	defer rt.mu.Unlock()
	switch {
	case rt.closed:
		return nil, codeStudioHistoryUnavailable(errCodeStudioHistoryClosing)
	case rt.store == nil:
		return nil, codeStudioHistoryUnavailable(rt.openErr)
	}
	return rt.store, nil
}

func (s *Server) openCodeStudioHistoryLocked() {
	rt := &s.codeStudioHistory
	dataDir := ""
	if s.Cfg != nil {
		s.CfgMu.RLock()
		dataDir = s.Cfg.Directories.DataDir
		s.CfgMu.RUnlock()
	}
	dir := codeStudioHistoryDir(dataDir)
	if dir == "" {
		rt.openErr, rt.retryAt = errors.New("no data directory is configured"), time.Now().Add(codeStudioHistoryRetry)
		return
	}
	opening := make(chan struct{})
	rt.opening = opening
	rt.busy.Go(func() {
		store, err := codehistory.Open(dir, s.Logger)
		rt.mu.Lock()
		defer rt.mu.Unlock()
		rt.openErr, rt.opening = err, nil
		switch {
		case err != nil:
			rt.retryAt = time.Now().Add(codeStudioHistoryRetry)
		case rt.closed: // the shutdown did not wait for it
			_ = store.Close()
		default:
			rt.store = store
		}
		close(opening)
	})
}

// queueCodeStudioHistory runs a change after all earlier ones of the workspace. Versions
// may be refused when too many wait already; a change that keeps the history consistent,
// such as a rename, never is.
func (s *Server) queueCodeStudioHistory(ws string, version bool, run func(ctx context.Context, store *codehistory.Store) error) (*codeStudioHistoryJob, error) {
	versions := 0
	if version {
		versions = 1
	}
	return s.queueCodeStudioVersions(ws, versions, run)
}

// queueCodeStudioVersions is queueCodeStudioHistory for a change that holds as much memory
// as the given number of versions.
func (s *Server) queueCodeStudioVersions(ws string, versions int, run func(ctx context.Context, store *codehistory.Store) error) (*codeStudioHistoryJob, error) {
	rt := &s.codeStudioHistory
	job := &codeStudioHistoryJob{run: run, versions: versions, done: make(chan struct{})}
	rt.mu.Lock()
	defer rt.mu.Unlock()
	if rt.closing {
		return nil, codeStudioHistoryUnavailable(errCodeStudioHistoryClosing)
	}
	waiting, working := rt.queues[ws]
	queued := 0
	for _, earlier := range waiting {
		queued += max(earlier.versions, 1)
	}
	if versions > 0 && queued >= codeStudioHistoryQueued {
		return nil, errCodeStudioHistoryBusy
	}
	if rt.queues == nil {
		rt.queues = map[string][]*codeStudioHistoryJob{}
		rt.jobs, rt.stopJobs = context.WithCancel(context.Background())
		rt.chores, rt.stopChores = context.WithCancel(context.Background())
	}
	rt.queues[ws] = append(waiting, job)
	if !working {
		rt.busy.Go(func() { s.recordCodeStudioHistory(ws) })
	}
	return job, nil
}

// wait reports whether the change was finished before ctx or the limit ended.
func (job *codeStudioHistoryJob) wait(ctx context.Context, limit time.Duration) bool {
	timer := time.NewTimer(limit)
	defer timer.Stop()
	select {
	case <-job.done:
		return true
	case <-timer.C:
	case <-ctx.Done():
	}
	return false
}

func (s *Server) recordCodeStudioHistory(ws string) {
	rt := &s.codeStudioHistory
	for {
		rt.mu.Lock()
		if len(rt.queues[ws]) == 0 {
			delete(rt.queues, ws)
			rt.mu.Unlock()
			return
		}
		job := rt.queues[ws][0]
		rt.queues[ws] = rt.queues[ws][1:]
		rt.mu.Unlock()

		// A slow disk can take long to open the store. The change waits, it is not dropped.
		store, err := s.codeStudioHistoryStore(rt.jobs)
		ctx, cancel := context.WithTimeout(rt.jobs, codeStudioHistoryJobLimit)
		if err == nil {
			err = job.run(ctx, store)
			if failed := store.Sync(ctx); err == nil { // versions of a finished job survive a power failure
				err = failed
			}
		}
		cancel()
		job.err = err
		close(job.done)
		if err != nil {
			s.reportCodeStudioHistory(err)
		} else if job.versions > 0 {
			rt.failing.Store(false)
		}
		if store != nil && store.PruneDue() {
			rt.busy.Go(func() { s.pruneCodeStudioHistory(rt.chores, store) })
		}
	}
}

// reportCodeStudioHistory logs the first failure of a row, not every save.
func (s *Server) reportCodeStudioHistory(err error) {
	if errors.Is(err, context.Canceled) || errors.Is(err, errCodeStudioHistoryClosing) || s.Logger == nil ||
		!s.codeStudioHistory.failing.CompareAndSwap(false, true) {
		return
	}
	if coded, ok := err.(*codeStudioRemoteError); ok && coded.Err != nil {
		err = coded.Err
	}
	s.Logger.Warn("Code Studio local history does not record; saving files is not affected", "error", err)
}

// pruneCodeStudioHistory enforces the limits and drops the history of workspaces that no
// longer exist, which a crash during their removal can leave behind.
func (s *Server) pruneCodeStudioHistory(ctx context.Context, store *codehistory.Store) {
	recorded, err := store.Workspaces(ctx) // before the list of workspaces: a new one is in both
	if err == nil {
		var known map[string]bool
		if known, err = s.codeStudioWorkspaceIDs(ctx); err == nil {
			for _, ws := range recorded {
				if !known[ws] {
					err = errors.Join(err, store.PurgeWorkspace(ctx, ws))
				}
			}
		}
	}
	if err = errors.Join(err, store.Prune(ctx)); err != nil && ctx.Err() == nil && s.Logger != nil {
		s.Logger.Warn("Code Studio local history was not cleaned up completely", "error", err)
	}
}

func (s *Server) codeStudioWorkspaceIDs(ctx context.Context) (map[string]bool, error) {
	workspaces, err := newCodeStudioHandlers(s).workspaceStore(ctx)
	if err != nil {
		return nil, err
	}
	records, err := workspaces.List(ctx)
	if err != nil {
		return nil, err
	}
	ids := map[string]bool{codeStudioLocalWorkspaceID: true}
	for _, rec := range records {
		ids[rec.ID] = true
	}
	return ids, nil
}

// startCodeStudioHistory opens the store at server start, which also seals the checkpoints
// of a crashed server and prunes. Without Code Studio nothing is opened.
func (s *Server) startCodeStudioHistory() {
	s.CfgMu.RLock()
	enabled := s.Cfg.VirtualDesktop.Enabled && s.Cfg.VirtualDesktop.CodeStudio.Enabled && s.Cfg.Directories.DataDir != ""
	s.CfgMu.RUnlock()
	if enabled {
		_, _ = s.queueCodeStudioHistory("", false, func(context.Context, *codehistory.Store) error { return nil })
	}
}

// closeCodeStudioHistory records what is still waiting, within a time limit, and closes
// the store. Later changes are refused.
func (s *Server) closeCodeStudioHistory() {
	rt := &s.codeStudioHistory
	rt.mu.Lock()
	rt.closing = true
	stopJobs, stopChores := rt.stopJobs, rt.stopChores
	rt.mu.Unlock()
	if stopChores != nil {
		stopChores()
		defer stopJobs()
	}
	idle := make(chan struct{})
	go func() {
		rt.busy.Wait()
		close(idle)
	}()
	select {
	case <-idle:
	case <-time.After(codeStudioHistoryShutdown):
		if s.Logger != nil {
			s.Logger.Warn("Code Studio local history closes before it has finished; the last versions can be missing")
		}
		if stopJobs != nil {
			stopJobs()
		}
		select {
		case <-idle:
		case <-time.After(time.Second):
		}
	}
	rt.mu.Lock()
	store := rt.store
	rt.store, rt.closed = nil, true
	rt.mu.Unlock()
	if store == nil {
		return
	}
	if err := store.Close(); err != nil && s.Logger != nil {
		s.Logger.Warn("Failed to close the Code Studio local history", "error", err)
	}
}
