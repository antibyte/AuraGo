package cydcreator

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"
)

// Simulator runs one private copy of a verified build. Only an interactive
// run may receive input. A successful process exit does not imply a pass.
type Simulator interface {
	Run(context.Context, SimulationRequest, <-chan SimulatorInput, func(SimulatorEvent) error) error
}

type SimulationRequest struct {
	BuildID            string
	Board              Board
	Image              []byte
	Interactive, Setup bool
	Target             string
}

// SimulatorInput is a pointer event in native display pixels.
type SimulatorInput struct {
	X    int  `json:"x"`
	Y    int  `json:"y"`
	Down bool `json:"down"`
}

// Only the server adapter can report completion or a hardware limitation.
type SimulatorEvent struct {
	Type   string `json:"type"`
	Text   string `json:"text,omitempty"`
	Width  int    `json:"width,omitempty"`
	Height int    `json:"height,omitempty"`
	Pixels []byte `json:"pixels,omitempty"`
}

const (
	SimQueued      = "queued"
	SimRunning     = "running"
	SimPassed      = "passed"
	SimCrash       = "crash"
	SimUnsupported = "unsupported"
	SimUnclear     = "inconclusive"
	SimSetup       = "setup"
	SimRevision    = "7b6559d7c727f5fff016cb89bc402ec668623d4d"
)

// SimulationResult is part of the build row, never part of a project export.
// Only structured evidence is retained. UART text is untrusted.
type SimulationResult struct {
	Status      string      `json:"status"`
	Reason      string      `json:"reason,omitempty"`
	Revision    string      `json:"revision"`
	ImageSHA256 string      `json:"image_sha256"`
	Attempt     int         `json:"attempt"`
	DurationMS  int64       `json:"duration_ms,omitempty"`
	Diagnostic  *Diagnostic `json:"diagnostic,omitempty"`
	Confirmed   bool        `json:"confirmed,omitempty"`
}

func newSimulationResult(b Build) *SimulationResult {
	r := &SimulationResult{Status: SimQueued, Revision: SimRevision, Attempt: 1}
	for _, a := range b.Artifacts {
		if a.Name == ArtifactMergedBin {
			r.ImageSHA256 = a.SHA256
		}
	}
	return r
}

func (b Build) SimulationPending() bool {
	r := b.Simulation
	return r != nil && (r.Status == SimQueued || r.Status == SimRunning)
}

func (b Build) otaBlocked() bool {
	return b.SimulationPending() || (b.Simulation != nil && (b.Simulation.Confirmed || b.Simulation.Status == SimCrash))
}

func (s *Service) SimulationRequest(ctx context.Context, id string, interactive, setup bool) (SimulationRequest, error) {
	b, err := s.GetBuild(ctx, id)
	if err != nil {
		return SimulationRequest{}, err
	}
	if b.Status != BuildSucceeded || !validBuildID(b.ID) {
		return SimulationRequest{}, buildNotFound(id)
	}
	board, err := BoardByID(b.Board)
	if err != nil {
		return SimulationRequest{}, err
	}
	img, err := s.readArtifact(id, ArtifactMergedBin, 16<<20)
	if err != nil {
		return SimulationRequest{}, fmt.Errorf("read simulator image: %w", err)
	}
	if len(img) == 0 || len(img) > board.FlashMB<<20 || newSimulationResult(b).ImageSHA256 != sha256Hex(img) {
		return SimulationRequest{}, NewError(CodeBuildFailed, "firmware integrity check failed", nil)
	}
	return SimulationRequest{BuildID: id, Board: board, Image: img, Interactive: interactive, Setup: setup}, nil
}

// Simulate binds the ephemeral emulator to this request and service lifetime.
// An interactive session never changes the verdict used for publication.
func (s *Service) Simulate(ctx context.Context, id string, setup bool, target string, input <-chan SimulatorInput, emit func(SimulatorEvent) error) error {
	if s.simulator == nil {
		return ErrSimulationUnsupported
	}
	select {
	case s.simInteractive <- struct{}{}:
		defer func() { <-s.simInteractive }()
	default:
		return NewError(CodeBusy, "simulator in use", nil)
	}
	s.jobs.mu.Lock()
	if s.jobs.closing {
		s.jobs.mu.Unlock()
		return context.Canceled
	}
	s.wg.Add(1)
	s.jobs.mu.Unlock()
	defer s.wg.Done()
	ctx, cancel := context.WithTimeout(ctx, 20*time.Minute)
	defer cancel()
	stop := context.AfterFunc(s.ctx, cancel)
	defer stop()
	req, err := s.SimulationRequest(ctx, id, true, setup)
	if err != nil {
		return err
	}
	req.Target = target
	return s.simulator.Run(ctx, req, input, func(event SimulatorEvent) error {
		if event.Type == "serial" && s.scrub != nil {
			event.Text = s.scrub(event.Text)
		}
		return emit(event)
	})
}

func (s *Service) wakeSimulation() {
	select {
	case s.simWake <- struct{}{}:
	default:
	}
}

// The durable queue is part of the same transaction as the successful
// build. One worker bounds concurrency, independently of the compiler.
func (s *Service) simulationWorker() {
	defer s.wg.Done()
	retry := time.NewTicker(5 * time.Second)
	defer retry.Stop()
	for s.ctx.Err() == nil {
		var id string
		err := s.db.QueryRowContext(s.ctx, `SELECT id FROM cc_builds WHERE status='succeeded'
   AND CASE WHEN json_valid(simulation) THEN json_extract(simulation,'$.status') END IN ('queued','running') ORDER BY finished_at,id LIMIT 1`).Scan(&id)
		if err == nil {
			err = s.runSimulation(id)
			if err == nil {
				continue
			}
		}
		if !errors.Is(err, sql.ErrNoRows) && s.ctx.Err() == nil {
			s.logger.Warn("CYD simulation queue", "error", err)
		}
		select {
		case <-s.ctx.Done():
			return
		case <-retry.C:
		case <-s.simWake:
		}
	}
}

func (s *Service) saveSimulation(ctx context.Context, b Build, prior string) error {
	res, err := s.db.ExecContext(ctx, "UPDATE cc_builds SET simulation=? WHERE id=? AND simulation=?", mustJSON(b.Simulation), b.ID, prior)
	if err != nil {
		return fmt.Errorf("save CYD test: %w", err)
	}
	if n, err := res.RowsAffected(); err != nil || n != 1 {
		return NewError(CodeBusy, "build changed during simulation", nil)
	}
	s.Emit(b.ProjectID, EventBuildStatus, b.JobID, b.ID, map[string]any{"build": b})
	return nil
}

// Retest never erases a confirmed failure just because a later run times out.
func (s *Service) Retest(ctx context.Context, id string) (Build, error) {
	if s.simulator == nil {
		return Build{}, NewError(CodeDisabled, "simulator is off", nil)
	}
	b, err := s.GetBuild(ctx, id)
	if err != nil {
		return Build{}, err
	}
	unlock := s.lockProject(b.ProjectID)
	defer unlock()
	b, err = s.GetBuild(ctx, id)
	if err != nil {
		return Build{}, err
	}
	if b.Status != BuildSucceeded || b.SimulationPending() {
		return Build{}, NewError(CodeBusy, "build is not ready", nil)
	}
	prior := mustJSON(b.Simulation)
	r := newSimulationResult(b)
	if b.Simulation != nil {
		r.Attempt = b.Simulation.Attempt + 1
		r.Confirmed = b.Simulation.Confirmed
	}
	b.Simulation = r
	if err = s.saveSimulation(ctx, b, prior); err != nil {
		return Build{}, err
	}
	s.wakeSimulation()
	return b, nil
}

func (s *Service) runSimulation(id string) error {
	b, err := s.GetBuild(s.ctx, id)
	if err != nil {
		return err
	}
	if !b.SimulationPending() {
		return nil
	}
	r := b.Simulation
	old := mustJSON(r)
	r.Revision = SimRevision
	r.Status = SimRunning
	if err = s.saveSimulation(s.ctx, b, old); err != nil {
		return err
	}
	old = mustJSON(r)
	result := *r // The queued/running event must remain an immutable snapshot.
	r, b.Simulation = &result, &result
	start := time.Now()
	ctx, cancel := context.WithTimeout(s.ctx, 3*time.Minute)
	defer cancel()
	req, err := s.SimulationRequest(ctx, id, false, false)
	r.Status, r.Reason = SimUnclear, "image"
	if err == nil {
		s.evaluateSimulation(ctx, req, r)
	}
	if s.ctx.Err() != nil {
		return s.ctx.Err()
	} // Resume an interrupted run on restart.
	r.DurationMS = time.Since(start).Milliseconds()
	if err = s.saveSimulation(s.ctx, b, old); err != nil {
		return err
	}
	s.applyRetention(b.ProjectID)
	return nil
}

func (s *Service) waitForSimulation(ctx context.Context, b Build) (Build, error) {
	if !b.SimulationPending() {
		return b, nil
	}
	tick := time.NewTicker(200 * time.Millisecond)
	defer tick.Stop()
	for b.SimulationPending() {
		select {
		case <-ctx.Done():
			return Build{}, context.Cause(ctx)
		case <-tick.C:
		}
		var err error
		b, err = s.GetBuild(ctx, b.ID)
		if err != nil {
			return Build{}, err
		}
	}
	return b, nil
}
