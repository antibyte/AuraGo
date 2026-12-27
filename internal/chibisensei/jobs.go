package chibisensei

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"github.com/google/uuid"
)

// Job states.
const (
	JobQueued    = "queued"
	JobRunning   = "running"
	JobSucceeded = "succeeded"
	JobFailed    = "failed"
	JobCancelled = "cancelled"
)

const (
	progressInterval = 500 * time.Millisecond
	maxListedJobs    = 50
)

// cancelWait bounds how long Cancel, CancelProject and Close wait for a job (a variable so a test can shorten it).
var cancelWait = 10 * time.Second

// llmJobSlots is how many generation or cleaning jobs run at once across all projects (a variable so a test can
// change it before it creates a runner). Further ones stay queued until a slot frees.
var llmJobSlots = 2

// ioJobSlots is how many import or export jobs run at once in the whole process (a variable so a test can change it
// before it creates a runner). Further ones stay queued until a slot frees.
var ioJobSlots = 2

// finalWriteBackoff are the waits before the retries of the final job write (a variable so a test can shorten them);
// together with the attempts themselves they stay within about one minute.
var finalWriteBackoff = []time.Duration{200 * time.Millisecond, time.Second, 3 * time.Second, 10 * time.Second}

// usesIOSlot says whether a job kind is a file import or export.
func usesIOSlot(kind string) bool { return kind == "import_file" || kind == "export" }

// usesLLMSlot says whether a job kind calls a model and so needs one of the slots.
func usesLLMSlot(kind string) bool { return kind == "generate" || kind == "clean" }

// Progress is the progress of a job.
type Progress struct {
	Done  int    `json:"done"`
	Total int    `json:"total"`
	Phase string `json:"phase"`
}

// JobResult is the outcome of a job; unused fields stay empty.
type JobResult struct {
	RowsAdded   int     `json:"rows_added"`
	RowsSkipped int     `json:"rows_skipped"`
	BatchID     string  `json:"batch_id,omitempty"`
	Issues      []Issue `json:"issues,omitempty"`
	Suggestions int     `json:"suggestions,omitempty"`
	Withheld    int     `json:"withheld,omitempty"`
	Rows        int     `json:"rows,omitempty"`
	Path        string  `json:"path,omitempty"`
	// CallsFailed counts model calls whose answer was unusable (cut or unparsable) while the job went on.
	CallsFailed int `json:"calls_failed,omitempty"`
	// LimitReached is true when rows of an imported file were left out because a row limit was reached.
	LimitReached bool `json:"limit_reached,omitempty"`
}

// Job is one background job of a project.
type Job struct {
	ID        string          `json:"id"`
	ProjectID string          `json:"project_id"`
	Kind      string          `json:"kind"`
	State     string          `json:"state"`
	Progress  Progress        `json:"progress"`
	Result    JobResult       `json:"result"`
	ErrorCode string          `json:"error_code"`
	Error     string          `json:"error"`
	Created   string          `json:"created"`
	Updated   string          `json:"updated"`
	Params    json.RawMessage `json:"-"`
}

func (j Job) terminal() bool {
	return j.State == JobSucceeded || j.State == JobFailed || j.State == JobCancelled
}

// JobError is a job failure with a stable code for the UI.
type JobError struct{ Code, Message string }

func (e *JobError) Error() string { return e.Code + ": " + e.Message }

// JobFunc is the body of a job. It must stop promptly when ctx is cancelled and may return a partial result with
// the context error. report must not be called while a transaction or cursor of the store is open.
type JobFunc func(ctx context.Context, report func(Progress)) (JobResult, error)

type activeJob struct {
	project string
	cancel  context.CancelFunc
	done    chan struct{}
}

// Runner runs the jobs of all projects.
type Runner struct {
	st    *Store
	hub   *Hub
	slots chan struct{} // generation and cleaning jobs hold one while they run
	io    chan struct{} // import and export jobs hold one while they run

	// finalWrite stores the final state of a job; nil means the store (a test can inject failures).
	finalWrite func(ctx context.Context, query string, args ...any) error
	// slotWrite stores the queued -> running change of a job; nil means the store (a test can inject failures).
	slotWrite func(ctx context.Context, query string, args ...any) error

	mu     sync.Mutex
	active map[string]*activeJob
	wg     sync.WaitGroup
	closed bool
	log    *slog.Logger
}

// NewRunner returns a runner; hub may be nil.
func NewRunner(st *Store, hub *Hub) *Runner {
	return &Runner{st: st, hub: hub, slots: make(chan struct{}, llmJobSlots), io: make(chan struct{}, ioJobSlots), active: map[string]*activeJob{}, log: slog.Default()}
}

// SetLogger sets the logger that receives the causes of failed jobs (they are never stored).
func (r *Runner) SetLogger(l *slog.Logger) {
	if l == nil {
		return
	}
	r.mu.Lock()
	r.log = l
	r.mu.Unlock()
}

func (r *Runner) publish(j Job) {
	if r.hub != nil {
		r.hub.Publish(j.ProjectID, Event{Name: "job", Data: j})
	}
}

// Recover marks every queued or running job failed with error_code "interrupted" (called once at runtime open).
func (r *Runner) Recover(ctx context.Context) error {
	_, err := r.st.db.ExecContext(ctx, `UPDATE jobs SET state=?, error_code='interrupted', error=?, updated=? WHERE state IN (?,?)`,
		JobFailed, "The job was interrupted by a restart.", r.st.stamp(), JobQueued, JobRunning)
	if err != nil {
		return err
	}
	_, err = r.st.db.ExecContext(ctx, `UPDATE batches SET open=0 WHERE open=1`)
	return err
}

// slotFor returns the slot channel a job kind needs, or nil.
func (r *Runner) slotFor(kind string) chan struct{} {
	switch {
	case usesLLMSlot(kind):
		return r.slots
	case usesIOSlot(kind):
		return r.io
	}
	return nil
}

// Start inserts a running job and runs fn in a goroutine. See the plan for the outcome rules.
func (r *Runner) Start(parent context.Context, release func(), projectID, kind string, params any, total int, fn JobFunc) (Job, error) {
	fail := func(err error) (Job, error) {
		if release != nil {
			release()
		}
		return Job{}, err
	}
	pj, err := json.Marshal(params)
	if err != nil {
		return fail(err)
	}
	if params == nil {
		pj = []byte("{}")
	}
	r.mu.Lock()
	if r.closed {
		r.mu.Unlock()
		return fail(errors.New("chibisensei: job runner closed"))
	}
	n, err := r.liveJobsLocked(parent, projectID, kind)
	if err != nil {
		r.mu.Unlock()
		return fail(err)
	}
	if n > 0 {
		r.mu.Unlock()
		return fail(ErrJobActive)
	}
	now := r.st.stamp()
	job := Job{ID: uuid.NewString(), ProjectID: projectID, Kind: kind, State: JobRunning,
		Progress: Progress{Total: total}, Created: now, Updated: now, Params: pj}
	// A model job takes a free slot at once; without one it starts queued and the goroutine waits for a slot.
	holdsSlot := false
	slot := r.slotFor(kind)
	if slot != nil {
		select {
		case slot <- struct{}{}:
			holdsSlot = true
		default:
			job.State = JobQueued
		}
	}
	progJSON, _ := json.Marshal(job.Progress)
	result, err := r.st.db.ExecContext(parent, `INSERT INTO jobs(id,project_id,kind,state,params_json,progress_json,result_json,error_code,error,created,updated)
		SELECT ?,id,?,?,?,?,'{}','','',?,? FROM projects WHERE id=? AND archived=0`,
		job.ID, kind, job.State, string(pj), string(progJSON), now, now, projectID)
	if err == nil {
		var n int64
		if n, err = result.RowsAffected(); err == nil && n == 0 {
			if _, err = r.st.GetProject(parent, projectID); err == nil {
				err = ErrProjectArchived
			}
		}
	}
	if err != nil {
		if holdsSlot {
			<-slot
		}
		r.mu.Unlock()
		return fail(err)
	}
	ctx, cancel := context.WithCancel(parent)
	aj := &activeJob{project: projectID, cancel: cancel, done: make(chan struct{})}
	r.active[job.ID] = aj
	r.wg.Add(1)
	r.mu.Unlock()
	r.publish(job)
	go r.run(ctx, aj, release, job, fn, holdsSlot)
	return job, nil
}

// liveJobsLocked counts the queued or running jobs of a project and kind that a goroutine of this runner owns. A
// non-terminal row nobody owns (its final write failed for good, or a crash left it) is an orphan: it is marked failed
// with the code of the startup recovery. The caller holds r.mu, which keeps the live set and the table consistent
// (Start inserts a row and registers it under the same lock); the database calls stay under it.
func (r *Runner) liveJobsLocked(ctx context.Context, projectID, kind string) (int, error) {
	rows, err := r.st.db.QueryContext(ctx, `SELECT id FROM jobs WHERE project_id=? AND kind=? AND state IN (?,?)`,
		projectID, kind, JobQueued, JobRunning)
	if err != nil {
		return 0, err
	}
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return 0, err
		}
		ids = append(ids, id)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return 0, err
	}
	live := 0
	for _, id := range ids {
		if _, ok := r.active[id]; ok {
			live++
			continue
		}
		if _, err := r.st.db.ExecContext(ctx, `UPDATE jobs SET state=?, error_code='interrupted', error=?, updated=? WHERE id=? AND state IN (?,?)`,
			JobFailed, "The job was interrupted by a restart.", r.st.stamp(), id, JobQueued, JobRunning); err != nil {
			return 0, err
		}
	}
	return live, nil
}

// acquireSlot waits for an LLM slot or for ctx; a queued job turns running once it has one.
func (r *Runner) acquireSlot(ctx context.Context, job *Job) error {
	slot := r.slotFor(job.Kind)
	select {
	case slot <- struct{}{}:
	case <-ctx.Done():
		return ctx.Err()
	}
	if err := ctx.Err(); err != nil {
		<-slot
		return err
	}
	fctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	now := r.st.stamp()
	var err error
	if r.slotWrite != nil {
		err = r.slotWrite(fctx, `UPDATE jobs SET state=?, updated=? WHERE id=? AND state=?`, JobRunning, now, job.ID, JobQueued)
	} else {
		var result sql.Result
		result, err = r.st.db.ExecContext(fctx, `UPDATE jobs SET state=?, updated=? WHERE id=? AND state=?`, JobRunning, now, job.ID, JobQueued)

		if err == nil {
			var changed int64
			changed, err = result.RowsAffected()
			if err == nil && changed == 0 {
				err = ErrNotFound
			}
		}
	}
	if err != nil {
		<-slot
		return err
	}
	job.State, job.Updated = JobRunning, now
	r.publish(*job)
	return nil
}

func (r *Runner) run(ctx context.Context, aj *activeJob, release func(), job Job, fn JobFunc, holdsSlot bool) {
	slot := r.slotFor(job.Kind)
	freeSlot := func() {
		if holdsSlot {
			holdsSlot = false
			<-slot
		}
	}
	defer freeSlot()
	defer r.wg.Done()
	defer close(aj.done)
	defer func() {
		r.mu.Lock()
		delete(r.active, job.ID)
		r.mu.Unlock()
	}()
	defer aj.cancel()
	if release != nil {
		defer release()
	}

	var pmu sync.Mutex
	last := job.Progress
	lastWrite := time.Now()
	report := func(p Progress) {
		pmu.Lock()
		last = p
		if time.Since(lastWrite) < progressInterval {
			pmu.Unlock()
			return
		}
		lastWrite = time.Now()
		pmu.Unlock()
		r.persistProgress(job, p)
	}

	var res JobResult
	var err error
	func() {
		defer func() {
			if v := recover(); v != nil {
				err = fmt.Errorf("job panicked: %v", v)
			}
		}()
		var waitErr error
		if job.State == JobQueued {
			// A wait that ended with the context still runs the function, without a slot: it returns at once
			// and only its defers run (refund of the reservation, release of the route).
			if waitErr = r.acquireSlot(ctx, &job); waitErr == nil {
				holdsSlot = true
			}
		}
		fctx := ctx
		if waitErr != nil && ctx.Err() == nil {
			// The wait failed on the database while the job is still wanted: fn sees an already cancelled context so
			// it does no work (only its defers run), and the job ends failed with the database error.
			var stop context.CancelFunc
			fctx, stop = context.WithCancel(ctx)
			stop()
		}
		res, err = fn(fctx, report)
		if waitErr != nil && (err == nil || ctx.Err() == nil) {
			err = waitErr
		}
	}()
	freeSlot()

	pmu.Lock()
	final := last
	pmu.Unlock()
	job.Progress = final
	job.Result = res
	switch {
	case err == nil:
		job.State = JobSucceeded
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		// the job's own time limit passed; a user cancel or a shutdown ends the context with Canceled
		job.State = JobFailed
		job.ErrorCode, job.Error = "timeout", "The job ran out of time."
	case ctx.Err() != nil || errors.Is(err, context.Canceled) || errors.Is(err, ErrNotFound):
		job.State = JobCancelled
	default:
		job.State = JobFailed
		var je *JobError
		if errors.As(err, &je) {
			job.ErrorCode, job.Error = je.Code, je.Message
		} else {
			job.ErrorCode, job.Error = "internal", "The job failed."
			r.mu.Lock()
			l := r.log
			r.mu.Unlock()
			l.Warn("Chibi Sensei job failed", "job", job.ID, "kind", job.Kind, "error", err)
		}
	}
	job.Updated = r.st.stamp()
	resJSON, _ := json.Marshal(res)
	progJSON, _ := json.Marshal(final)
	// The final write is retried on a context of its own (the job's context may be cancelled): a job row left
	// `running` without a goroutine would block every new job of its kind. Total time stays near one minute.
	var uerr error
	for attempt := 0; ; attempt++ {
		fctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		uerr = r.writeFinal(fctx, `UPDATE jobs SET state=?, progress_json=?, result_json=?, error_code=?, error=?, updated=? WHERE id=?`,
			job.State, string(progJSON), string(resJSON), job.ErrorCode, job.Error, job.Updated, job.ID)
		cancel()
		if uerr == nil || attempt >= len(finalWriteBackoff) {
			break
		}
		time.Sleep(finalWriteBackoff[attempt])
	}
	if uerr != nil {
		r.mu.Lock()
		l := r.log
		r.mu.Unlock()
		l.Warn("Chibi Sensei job state not stored", "job", job.ID, "error", uerr)
	}
	r.publish(job)
}

func (r *Runner) writeFinal(ctx context.Context, query string, args ...any) error {
	if r.finalWrite != nil {
		return r.finalWrite(ctx, query, args...)
	}
	_, err := r.st.db.ExecContext(ctx, query, args...)
	return err
}

func (r *Runner) persistProgress(job Job, p Progress) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	pj, _ := json.Marshal(p)
	now := r.st.stamp()
	if _, err := r.st.db.ExecContext(ctx, `UPDATE jobs SET progress_json=?, updated=? WHERE id=? AND state=?`, string(pj), now, job.ID, JobRunning); err != nil {
		return
	}
	job.Progress, job.Updated = p, now
	r.publish(job)
}

func waitDone(ch chan struct{}) {
	select {
	case <-ch:
	case <-time.After(cancelWait):
	}
}

// Cancel stops a job and returns it; a terminal job is returned as is. It waits until the job has finished.
func (r *Runner) Cancel(ctx context.Context, jobID string) (Job, error) {
	j, err := r.st.GetJob(ctx, jobID)
	if err != nil {
		return Job{}, err
	}
	if j.terminal() {
		return j, nil
	}
	r.mu.Lock()
	aj := r.active[jobID]
	r.mu.Unlock()
	if aj != nil {
		aj.cancel()
		waitDone(aj.done)
	} else {
		// no goroutine owns this job (left over from a crash): close it directly
		if _, err := r.st.db.ExecContext(ctx, `UPDATE jobs SET state=?, updated=? WHERE id=? AND state IN (?,?)`,
			JobCancelled, r.st.stamp(), jobID, JobQueued, JobRunning); err != nil {
			return Job{}, err
		}
	}
	return r.st.GetJob(ctx, jobID)
}

// CancelProject cancels every job of a project and waits for them (before the project is deleted).
func (r *Runner) CancelProject(projectID string) {
	r.mu.Lock()
	var list []*activeJob
	for _, aj := range r.active {
		if aj.project == projectID {
			list = append(list, aj)
		}
	}
	r.mu.Unlock()
	for _, aj := range list {
		aj.cancel()
	}
	for _, aj := range list {
		waitDone(aj.done)
	}
}

// Close cancels all jobs and waits for their goroutines, at most cancelWait.
func (r *Runner) Close() {
	r.mu.Lock()
	r.closed = true
	for _, aj := range r.active {
		aj.cancel()
	}
	l := r.log
	r.mu.Unlock()
	done := make(chan struct{})
	go func() { r.wg.Wait(); close(done) }()
	select {
	case <-done:
	case <-time.After(cancelWait):
		r.mu.Lock()
		for id := range r.active {
			l.Warn("Chibi Sensei job still running at close", "job", id)
		}
		r.mu.Unlock()
	}
}

const jobCols = `id,project_id,kind,state,params_json,progress_json,result_json,error_code,error,created,updated`

func scanJob(sc rowScanner) (Job, error) {
	var j Job
	var params, prog, res string
	if err := sc.Scan(&j.ID, &j.ProjectID, &j.Kind, &j.State, &params, &prog, &res, &j.ErrorCode, &j.Error, &j.Created, &j.Updated); err != nil {
		return Job{}, err
	}
	j.Params = json.RawMessage(params)
	_ = json.Unmarshal([]byte(prog), &j.Progress)
	_ = json.Unmarshal([]byte(res), &j.Result)
	return j, nil
}

// GetJob returns one job or ErrNotFound.
func (s *Store) GetJob(ctx context.Context, id string) (Job, error) {
	j, err := scanJob(s.db.QueryRowContext(ctx, `SELECT `+jobCols+` FROM jobs WHERE id=?`, id))
	if errors.Is(err, sql.ErrNoRows) {
		return Job{}, ErrNotFound
	}
	return j, err
}

// ListJobs lists the newest jobs of a project (at most 50), optionally only queued and running ones.
func (s *Store) ListJobs(ctx context.Context, projectID string, activeOnly bool) ([]Job, error) {
	q := `SELECT ` + jobCols + ` FROM jobs WHERE project_id=?`
	args := []any{projectID}
	if activeOnly {
		q += ` AND state IN (?,?)`
		args = append(args, JobQueued, JobRunning)
	}
	q += ` ORDER BY created DESC, rowid DESC LIMIT ?`
	rows, err := s.db.QueryContext(ctx, q, append(args, maxListedJobs)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Job{}
	for rows.Next() {
		j, err := scanJob(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, j)
	}
	return out, rows.Err()
}
