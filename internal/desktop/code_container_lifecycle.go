package desktop

import (
	"context"
	"fmt"
	"strings"
	"sync"
)

// Docker's compact list returns 12 characters. Inspect and Create can return the full ID.
func sameCodeContainerID(a, b string) bool {
	return a == b || len(a) == 12 && strings.HasPrefix(b, a) || len(b) == 12 && strings.HasPrefix(a, b)
}

func (s *CodeContainerService) containerGone(ctx context.Context, id string) bool {
	containers, err := s.docker.ListContainers(ctx, true)
	if err != nil {
		return false
	}
	for _, container := range containers {
		if sameCodeContainerID(container.ID, id) {
			return false
		}
	}
	return true
}

func (s *CodeContainerService) runningContainerLocked(ctx context.Context) (string, error) {
	s.mu.RLock()
	id, running := s.containerID, s.state == StateRunning
	s.mu.RUnlock()
	if !running || id == "" {
		return "", nil
	}
	inspect, err := s.docker.InspectContainer(ctx, id)
	if err != nil {
		if s.containerGone(ctx, id) {
			s.setState(StateStopped)
			return "", nil
		}
		s.setState(StateError)
		return "", fmt.Errorf("inspect code studio container: %w", err)
	}
	if !inspect.State.Running {
		return "", nil
	}
	s.mu.Lock()
	s.touchLocked()
	s.mu.Unlock()
	return id, nil
}

func (s *CodeContainerService) setState(state ContainerState) {
	s.mu.Lock()
	s.state = state
	if state != StateRunning {
		s.containerID = ""
	}
	s.mu.Unlock()
}

func (s *CodeContainerService) markRunning(id string) {
	s.mu.Lock()
	s.containerID, s.state, s.prepared = id, StateRunning, false
	s.touchLocked()
	s.mu.Unlock()
}

// HoldTerminal prevents idle shutdown until the returned idempotent release.
func (s *CodeContainerService) HoldTerminal(ctx context.Context, id string) (func(), error) {
	unlock, err := s.read(ctx, s.patience)
	if err != nil {
		return nil, err
	}
	defer unlock()
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.state != StateRunning || s.containerID != id {
		return nil, fmt.Errorf("code studio container changed")
	}
	s.activeSessions++
	s.touchLocked()
	var once sync.Once
	return func() {
		once.Do(func() {
			s.mu.Lock()
			defer s.mu.Unlock()
			s.activeSessions--
			s.touchLocked()
		})
	}, nil
}

// generation == 0 is an explicit stop. Idle callbacks must still own the timer. After an
// error nobody knows whether the container runs, so Docker has to say it.
func (s *CodeContainerService) stopContainerLocked(ctx context.Context, generation uint64) (err error) {
	s.mu.Lock()
	if generation != 0 && (generation != s.timerGeneration || s.activeSessions > 0 || s.state != StateRunning || s.containerID == "") {
		s.mu.Unlock()
		return nil
	}
	s.timerGeneration++
	if s.stopTimer != nil {
		s.stopTimer.Stop()
		s.stopTimer = nil
	}
	id, state := s.containerID, s.state
	s.mu.Unlock()
	if state == StateStopped {
		return nil
	}
	if generation != 0 {
		defer func() {
			if err != nil {
				s.mu.Lock()
				s.resetAutoStopTimerLocked()
				s.mu.Unlock()
			}
		}()
		before, inspectErr := s.docker.InspectContainer(ctx, id)
		if inspectErr != nil {
			if !s.containerGone(ctx, id) {
				return fmt.Errorf("inspect before code studio idle stop: %w", inspectErr)
			}
			s.setState(StateStopped)
			return nil
		}
		if !sameCodeContainerID(before.ID, id) {
			return fmt.Errorf("unexpected container before code studio idle stop")
		}
		if !before.State.Running {
			s.setState(StateStopped)
			return nil
		}
		id = before.ID
	} else if id == "" {
		found, container, err := s.findContainerLocked(ctx)
		if err != nil {
			return err
		}
		if id = found; !container.State.Running {
			s.setState(StateStopped)
			return nil
		}
	}
	if err := s.docker.ContainerAction(ctx, id, "stop"); err != nil {
		return fmt.Errorf("stop code studio container: %w", err)
	}
	if generation != 0 {
		after, err := s.docker.InspectContainer(ctx, id)
		if err != nil {
			if !s.containerGone(ctx, id) {
				return fmt.Errorf("inspect after code studio idle stop: %w", err)
			}
		} else if after.ID != id || after.State.Running {
			return fmt.Errorf("code studio idle stop not confirmed")
		} else {
			s.logger.Info("Code Studio idle-timeout stop request completed",
				"reason", "idle_timeout",
				"container_ref", id[:min(12, len(id))],
				"request_result", "ok",
				"inspected_running_before", true,
				"inspected_running_after", false)
		}
	}
	s.setState(StateStopped)
	return nil
}
