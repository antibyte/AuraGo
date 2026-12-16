package server

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"aurago/internal/forma"
	"aurago/internal/security"
	"aurago/internal/uid"
)

const (
	formaJobTimeout   = 3 * time.Minute
	formaSaveReserve  = 10 * time.Second
	formaActiveJobs   = 2
	formaRetainedJobs = 32
)

var errFormaJobBusy = errors.New("too many Forma jobs")

type formaJobInput struct {
	Prompt   string `json:"prompt"`
	ID       string `json:"id"`
	Revision int    `json:"revision"`
	Name     string `json:"name"`
	Source   string `json:"source"`
}

type formaJobView struct {
	ID         string            `json:"id"`
	Prompt     string            `json:"prompt,omitempty"`
	Status     string            `json:"status"`
	Stage      string            `json:"stage"`
	Code       string            `json:"code,omitempty"`
	Error      string            `json:"error,omitempty"`
	CreatedAt  time.Time         `json:"created_at"`
	UpdatedAt  time.Time         `json:"updated_at"`
	Model      *forma.Revision   `json:"model,omitempty"`
	Inspection *forma.Inspection `json:"inspection,omitempty"`
	Preview    *formaJobPreview  `json:"preview,omitempty"`
}

// A preview is immutable once published and held only while the job is active.
type formaJobPreview struct {
	Sequence   int              `json:"sequence"`
	Inspection forma.Inspection `json:"inspection"`
	glb, png   []byte
}

type formaJob struct {
	view   formaJobView // guarded by formaRuntime.jobsMu
	cancel context.CancelFunc
	epoch  uint64
	done   bool
}

func (j *formaJob) active() bool {
	return j.view.Status == "queued" || j.view.Status == "running"
}

func (j *formaJob) stop() {
	if j.active() {
		j.cancel()
		j.view.Status, j.view.Stage, j.view.UpdatedAt = "cancelled", "cancelled", time.Now().UTC()
		j.view.Preview = nil
	}
}

func (r *formaRuntime) cancelJobs() {
	r.jobsMu.Lock()
	defer r.jobsMu.Unlock()
	for _, job := range r.jobs {
		job.stop()
	}
}

func (r *formaRuntime) insertJob(job *formaJob, epoch uint64) error {
	r.jobsMu.Lock()
	defer r.jobsMu.Unlock()
	if epoch != r.epoch.Load() {
		return errFormaRevoked
	}
	if r.jobs == nil {
		r.jobs = make(map[string]*formaJob)
	}
	active := 0
	var oldest *formaJob
	for id, existing := range r.jobs {
		if !existing.done {
			active++
			continue
		}
		if time.Since(existing.view.UpdatedAt) > time.Hour {
			delete(r.jobs, id)
			continue
		}
		if oldest == nil || existing.view.UpdatedAt.Before(oldest.view.UpdatedAt) {
			oldest = existing
		}
	}
	if active >= formaActiveJobs {
		return errFormaJobBusy
	}
	if len(r.jobs) >= formaRetainedJobs && oldest != nil {
		delete(r.jobs, oldest.view.ID)
	}
	r.jobs[job.view.ID] = job
	return nil
}

func (r *formaRuntime) jobStage(job *formaJob, stage string) {
	r.jobsMu.Lock()
	defer r.jobsMu.Unlock()
	if job.active() {
		job.view.Status, job.view.Stage, job.view.UpdatedAt = "running", stage, time.Now().UTC()
	}
}

func (r *formaRuntime) jobPreview(job *formaJob, build forma.BuildResult) error {
	r.jobsMu.Lock()
	defer r.jobsMu.Unlock()
	if !job.active() {
		return context.Canceled
	}
	sequence := 1
	if job.view.Preview != nil {
		sequence = job.view.Preview.Sequence + 1
	}
	inspection := build.Inspection
	inspection.Text, inspection.Diagnostics = "", nil
	job.view.Preview = &formaJobPreview{Sequence: sequence, Inspection: inspection, glb: build.GLB, png: build.PNG}
	job.view.Status, job.view.Stage, job.view.UpdatedAt = "running", "generating", time.Now().UTC()
	return nil
}

func (r *formaRuntime) jobError(job *formaJob, err error, inspection *forma.Inspection) {
	r.jobsMu.Lock()
	defer r.jobsMu.Unlock()
	if !job.active() {
		return
	}
	_, code, message := formaError(err)
	job.view.Status, job.view.Stage = "failed", "failed"
	if code == "cancelled" {
		job.view.Status, job.view.Stage = "cancelled", "cancelled"
	}
	job.view.Code, job.view.Error, job.view.UpdatedAt = code, message, time.Now().UTC()
	job.view.Preview = nil
	if inspection != nil && (code == "agent_no_build" || code == "invalid_source" || code == "resource_limit" ||
		(code == "model_response_invalid" && !inspection.OK && len(inspection.Diagnostics) > 0)) {
		job.view.Inspection = inspection
	}
}

func (s *Server) handleFormaJobStart(w http.ResponseWriter, r *http.Request) {
	var input formaJobInput
	if !decodeFormaRequest(w, r, &input) {
		return
	}
	input.Prompt = strings.TrimSpace(input.Prompt)
	if input.Prompt == "" || len(input.Prompt) > 8000 || len(input.Source) > forma.MaxSourceBytes || len(input.Name) > 160 ||
		input.ID == "" && input.Revision != 0 || input.ID != "" && input.Revision < 1 ||
		security.Scrub(input.Source) != input.Source || security.Scrub(input.Prompt) != input.Prompt {
		writeFormaError(w, errFormaRequest, nil)
		return
	}
	acc, err := s.openForma(r.Context(), formaStudio, true)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	if input.ID != "" {
		model, err := acc.library.Get(r.Context(), formaOwnerScope, input.ID, 0)
		if err != nil {
			writeFormaError(w, err, nil)
			return
		}
		if model.Revision != input.Revision {
			writeFormaError(w, forma.ErrConflict, nil)
			return
		}
		if input.Source == "" {
			input.Source = model.Source
		}
	} else if strings.TrimSpace(input.Name) == "" {
		input.Name = "Forma"
	}
	route, err := s.resolveFormaRoute()
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	ctx, cancel, err := s.beginDesktopBackgroundRun(formaJobTimeout)
	if err != nil {
		writeFormaError(w, errFormaReadonly, nil)
		return
	}
	now := time.Now().UTC()
	view := formaJobView{ID: uid.New(), Prompt: input.Prompt, Status: "queued", Stage: "queued", CreatedAt: now, UpdatedAt: now}
	job := &formaJob{view: view, cancel: cancel, epoch: acc.epoch}
	if err := s.forma.insertJob(job, acc.epoch); err != nil {
		cancel()
		writeFormaError(w, err, nil)
		return
	}
	go s.runFormaJob(ctx, job, acc, route, input)
	writeFormaJSON(w, http.StatusAccepted, view)
}

func (s *Server) runFormaJob(ctx context.Context, job *formaJob, acc formaAccess, route formaRouteConfig, input formaJobInput) {
	defer func() {
		if recover() != nil {
			if s.Logger != nil {
				s.Logger.Error("Forma Studio job stopped unexpectedly", "job_id", job.view.ID)
			}
			s.forma.jobError(job, errFormaOffline, nil)
		}
		job.cancel()
		s.forma.jobsMu.Lock()
		job.done = true
		s.forma.jobsMu.Unlock()
	}()
	draft := formaDraft{server: s, job: job, access: acc, cfg: route.cfg}
	// The save runs on the job context; generation stops early enough to leave time for it.
	genCtx, genCancel := ctx, context.CancelFunc(func() {})
	if deadline, ok := ctx.Deadline(); ok {
		genCtx, genCancel = context.WithDeadline(ctx, deadline.Add(-formaSaveReserve))
	}
	err := draft.generate(genCtx, route, input)
	genCancel()
	if err != nil {
		s.forma.jobError(job, err, &draft.inspection)
		return
	}
	s.forma.jobStage(job, "saving")
	err = acc.publish(ctx, func() error {
		// Stop and publication are serialized under the same lock. A successful
		// Save changes the terminal job before cancellation can be acknowledged.
		s.forma.jobsMu.Lock()
		defer s.forma.jobsMu.Unlock()
		if !job.active() || ctx.Err() != nil {
			return context.Canceled
		}
		model, err := acc.library.Save(ctx, formaOwnerScope, forma.SaveRequest{
			ID: input.ID, ExpectedRevision: input.Revision, Name: input.Name, Source: draft.source, Build: draft.build,
		})
		if err != nil {
			return err
		}
		model.GLB, model.PNG = nil, nil
		job.view.Status, job.view.Stage, job.view.UpdatedAt = "completed", "completed", time.Now().UTC()
		job.view.Model = &model
		job.view.Preview = nil
		return nil
	})
	if err != nil {
		s.forma.jobError(job, err, nil)
	}
}

func (s *Server) handleFormaJobRead(w http.ResponseWriter, r *http.Request) {
	s.serveFormaJob(w, r, false)
}

func (s *Server) handleFormaJobCancel(w http.ResponseWriter, r *http.Request) {
	s.serveFormaJob(w, r, true)
}

func (s *Server) serveFormaJob(w http.ResponseWriter, req *http.Request, stop bool) {
	r := &s.forma
	r.jobsMu.Lock()
	job := r.jobs[req.PathValue("id")]
	if job == nil {
		r.jobsMu.Unlock()
		writeFormaError(w, forma.ErrNotFound, nil)
		return
	}
	if stop {
		job.stop()
	}
	view := job.view
	epoch := job.epoch
	r.jobsMu.Unlock()
	cfg := s.ConfigSnapshot()
	if formaPolicy(cfg, formaStudio, false) != nil {
		view.Model, view.Inspection, view.Prompt = nil, nil, ""
	}
	if epoch != r.epoch.Load() || formaPolicy(cfg, formaStudio, true) != nil {
		view.Preview = nil
	}
	writeFormaJSON(w, http.StatusOK, view)
}

func (s *Server) handleFormaJobPreview(w http.ResponseWriter, req *http.Request) {
	format, contentType := formaFormat(req.PathValue("format"))
	sequence, err := formaQueryInt(req, "sequence", 0, 1<<31-1)
	if (format != "glb" && format != "png") || err != nil || sequence < 1 {
		writeFormaError(w, errFormaRequest, nil)
		return
	}
	if err := formaPolicy(s.ConfigSnapshot(), formaStudio, true); err != nil {
		writeFormaError(w, err, nil)
		return
	}
	r := &s.forma
	r.jobsMu.Lock()
	var data []byte
	if job := r.jobs[req.PathValue("id")]; job != nil && job.epoch == r.epoch.Load() && job.active() {
		if preview := job.view.Preview; preview != nil && preview.Sequence == sequence {
			data = preview.glb
			if format == "png" {
				data = preview.png
			}
		}
	}
	r.jobsMu.Unlock()
	if len(data) == 0 {
		writeFormaError(w, forma.ErrNotFound, nil)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, req, "", time.Time{}, bytes.NewReader(data))
}
