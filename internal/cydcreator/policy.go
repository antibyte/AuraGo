package cydcreator

import "context"

// Policy is the live permission state of the service: the cyd_creator.enabled
// switch and the desktop's read-only mode. A service that never got one is
// enabled and writable.
type Policy struct {
	Enabled  bool
	ReadOnly bool
}

// Policy returns the current policy.
func (s *Service) Policy() Policy {
	if p := s.policy.Load(); p != nil {
		return *p
	}
	return Policy{Enabled: true}
}

// UpdatePolicy stores the policy (live config reload). New work is refused from
// the moment it returns. A blocking policy also stops active work, in the
// background: the caller holds the server's config lock, and jobs.mu can be
// held for seconds by a job start or a publication.
func (s *Service) UpdatePolicy(p Policy) {
	s.policy.Store(&p)
	if s.policyError(true) != nil {
		go s.stopBlockedWork()
	}
}

// policyError is the refusal of work under the current policy: CYD_DISABLED
// while switched off, CYD_READONLY for work that writes a project while the
// desktop is read-only, else nil.
func (s *Service) policyError(writes bool) error {
	p := s.Policy()
	switch {
	case !p.Enabled:
		return NewError(CodeDisabled, "CYD Creator was switched off", nil)
	case writes && p.ReadOnly:
		return NewError(CodeReadOnly, "the desktop is read-only", nil)
	}
	return nil
}

// stopBlockedWork cancels the active job run and its build; while switched off
// every other running or queued build too. Read-only leaves a user's own build
// alone: it writes no project files. A job awaiting confirmation has no run and
// stays. The policy is read again here, so a stop that was overtaken by a
// permitting policy does nothing.
func (s *Service) stopBlockedWork() {
	s.jobs.mu.Lock()
	if s.jobs.closing {
		s.jobs.mu.Unlock()
		return
	}
	s.wg.Add(1) // under jobs.mu, like launchRun: Close waits for this stop
	defer s.wg.Done()
	cause := s.policyError(true)
	if cause == nil {
		s.jobs.mu.Unlock()
		return
	}
	buildID := ""
	if run := s.jobs.active; run != nil {
		buildID = cancelRun(run, cause)
	}
	s.jobs.mu.Unlock()
	if buildID != "" {
		if err := s.CancelBuild(context.Background(), buildID); err != nil {
			s.logger.Warn("CYD Creator job build could not be cancelled", "build_id", buildID, "error", err)
		}
	}
	s.cancelBuildsWhileDisabled()
}

// cancelBuildsWhileDisabled cancels the running build and every queued one if
// the service is still switched off. The check shares buildsMu with
// StartBuild's append, so no build is queued behind this pass.
func (s *Service) cancelBuildsWhileDisabled() {
	s.buildsMu.Lock()
	if s.policyError(false) == nil {
		s.buildsMu.Unlock()
		return
	}
	if s.running != nil {
		s.running.cancel(errBuildCancelled)
	}
	queued := s.queue
	s.queue = nil
	s.buildsMu.Unlock()
	for _, qb := range queued {
		_ = s.finishCancelledBuild(qb) // finishBuild logs its failure
	}
}
