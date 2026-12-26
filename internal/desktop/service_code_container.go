package desktop

import (
	"context"
	"errors"
	"time"
)

// Changed settings and the container of Code Studio. A container that they still allow goes
// over to the next service with all its programs; every other one ends with its work. Whoever
// saves a setting holds locks that the whole desktop needs, so nothing here waits for Docker
// or for somebody who does.

// codeContainerStopTime bounds the calls to Docker that end the container of a service.
const codeContainerStopTime = 30 * time.Second

// errCodeContainerLetGo ends the work of a service that had to let go of its container.
var errCodeContainerLetGo = errors.New("the settings no longer allow this container")

// codeContainerStays reports whether the container made for the settings now may go on under
// next. One with network access must not when that is switched off, and none can change its
// folder or its Docker host. Image, resources and new network access are for the next one.
func codeContainerStays(now, next Config) bool {
	return next.Enabled && next.CodeStudio.Enabled && (next.CodeStudio.AllowNetwork || !now.CodeStudio.AllowNetwork) &&
		now.WorkspaceDir == next.WorkspaceDir && now.DockerHost == next.DockerHost
}

// HandOverCodeContainer lets next, the service for changed settings, go on with the Code
// Studio container of s and the programs in it, so that Close leaves them alone. A container
// that the new settings do not allow stays with s and ends.
func (s *Service) HandOverCodeContainer(next *Service) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !codeContainerStays(s.cfg, next.cfg) {
		s.codeContainer.letGo(true)
	}
	if s.closed || s.codeContainer.HasLetGo() {
		return
	}
	s.codeContainer.changeSettings(next.cfg.CodeStudio)
	s.codeContainer.readOnly.Store(next.cfg.ReadOnly)
	next.codeContainer, s.codeContainerGone = s.codeContainer, true
}

// FollowSettings ends the container of Code Studio as soon as settings are saved that do not
// allow it. The next service comes only with the next request to the desktop, and until then
// a job could still bring the container that the user has just forbidden. Without Code Studio
// s has none to give up, and it stays the service of these settings.
func (s *Service) FollowSettings(next Config) {
	if !s.cfg.CodeStudio.Enabled {
		return
	}
	if normalized, err := normalizeConfig(next); err == nil && !codeContainerStays(s.cfg, normalized) {
		s.codeContainer.letGo(true)
	}
}

// SetContainerEnds makes s wait for the containers that earlier services have let go of.
// Call it before s is used.
func (s *Service) SetContainerEnds(ends *ContainerEnds) {
	s.containerEnds, s.codeContainer.ends, s.openSCADContainer.ends = ends, ends, ends
}

// changeSettings is for the container that comes next. The running one stays as it is, and a
// start or an update in progress goes on with what it began with.
func (s *CodeContainerService) changeSettings(cfg CodeStudioConfig) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.cfg.CodeStudio != cfg {
		s.cfg.CodeStudio = cfg
		s.resetAutoStopTimerLocked()
	}
}

// settings returns what a start, an update or a look at the container works with until it
// is done. The rest of the configuration never changes.
func (s *CodeContainerService) settings() CodeStudioConfig {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.cfg.CodeStudio
}

// HasLetGo reports whether this service has given up its container. It never gets one again.
func (s *CodeContainerService) HasLetGo() bool { return s.inCharge.Err() != nil }

// whileInCharge returns a context that also ends when the service lets go of its container.
func (s *CodeContainerService) whileInCharge(ctx context.Context) (context.Context, context.CancelFunc) {
	ctx, cancel := context.WithCancel(ctx)
	stop := context.AfterFunc(s.inCharge, cancel)
	return ctx, func() { stop(); cancel() }
}

// toTheEnd is for work that has ended the programs of the user: it finishes, although nobody
// waits any more, because half of it would leave him without a container. Only a container
// that the settings no longer allow does not come.
func (s *CodeContainerService) toTheEnd(ctx context.Context) (context.Context, context.CancelFunc) {
	ctx, end := context.WithTimeout(context.WithoutCancel(ctx), codeUpdateLimit)
	ctx, done := s.whileInCharge(ctx)
	return ctx, func() { done(); end() }
}

// letGo ends this service. Nobody gets in any more, work in progress breaks off, and the
// container stops in the background as soon as that work has left it. forbidden also ends one
// that has run since an earlier AuraGo and that nobody has used through this service yet, but
// only if somebody has asked for it: the name can belong to another AuraGo on this host.
func (s *CodeContainerService) letGo(forbidden bool) {
	s.mu.Lock()
	first := !s.HasLetGo()
	s.leave()
	s.mu.Unlock()
	if !first {
		return
	}
	s.ends.begin(s.place(), func() {
		// Every call to Docker has a limit, so whoever is still in there leaves soon.
		if s.lifecycle.Acquire(context.Background(), codeContainerReaders) != nil {
			return
		}
		defer s.lifecycle.Release(codeContainerReaders)
		ctx, cancel := context.WithTimeout(context.Background(), codeContainerStopTime)
		defer cancel()
		if forbidden && s.asked.Load() && s.State() == StateStopped {
			s.setState(StateError) // Docker has to say whether it runs
		}
		err := s.discardFreshLocked(ctx)
		if err == nil {
			err = s.stopContainerLocked(ctx, 0)
		}
		if err != nil {
			s.logger.Warn("code studio could not end its container", "error", err)
		}
	})
}

// discardFreshLocked removes the container that was just created, before anybody has got it.
func (s *CodeContainerService) discardFreshLocked(ctx context.Context) error {
	id := s.fresh
	if id == "" {
		return nil
	}
	docker, ok := s.docker.(CodeContainerUpdater)
	if !ok {
		if err := s.docker.ContainerAction(ctx, id, "remove"); err != nil {
			return err
		}
	} else {
		stopErr := s.docker.ContainerAction(ctx, id, "stop") // a running one cannot be removed
		if err := docker.RemoveContainer(ctx, id); err != nil {
			return errors.Join(stopErr, err)
		}
	}
	s.fresh = ""
	s.setState(StateStopped)
	return nil
}
