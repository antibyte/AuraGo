package desktop

import "context"

// HandOverCodeContainer lets next, the service for changed settings, go on with the Code
// Studio container of s and the programs in it, so that Close leaves them alone. A container
// that the new settings do not allow stays with s: one with network access although it is
// switched off now, with another workspace or on another Docker host.
func (s *Service) HandOverCodeContainer(next *Service) {
	s.mu.Lock()
	defer s.mu.Unlock()
	old, cfg := s.cfg, next.cfg
	if s.closed || !cfg.CodeStudio.Enabled || old.CodeStudio.AllowNetwork && !cfg.CodeStudio.AllowNetwork ||
		old.WorkspaceDir != cfg.WorkspaceDir || old.DockerHost != cfg.DockerHost {
		return
	}
	if old.CodeStudio != cfg.CodeStudio {
		s.codeContainer.changeSettings(cfg.CodeStudio)
	}
	s.codeContainer.readOnly.Store(cfg.ReadOnly)
	next.codeContainer, s.codeContainerGone = s.codeContainer, true
}

// changeSettings needs both locks, because each of them is enough to read the settings. The
// running container stays as it is; image, resources and network are for the next one.
func (s *CodeContainerService) changeSettings(cfg CodeStudioConfig) {
	if unlock, err := s.lifecycle.change(context.Background(), 0); err == nil {
		defer unlock()
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cfg.CodeStudio = cfg
	s.resetAutoStopTimerLocked()
}
