package server

import (
	"aurago/internal/memory"
	"aurago/internal/security"
)

// A config save, a provider save and an OAuth token replace LLMGuardian while
// requests, flows, bots and pollers read it. So read and write the field only
// through the functions below.
//
// runtimeRefsMu is a leaf: nothing else is locked while it is held, so a reader may
// hold CfgMu, DesktopMu or no lock. Writers also hold CfgMu.
//
// An old guardian stays usable for a run that already holds it.
//
// LongTermMem is one object for the whole run. Never replace the field, because
// background services keep the store; the setup switches it on in place with
// EnableEmbeddings.

func (s *Server) currentLLMGuardian() *security.LLMGuardian {
	s.runtimeRefsMu.RLock()
	defer s.runtimeRefsMu.RUnlock()
	return s.LLMGuardian
}

func (s *Server) replaceLLMGuardian(next *security.LLMGuardian) {
	s.runtimeRefsMu.Lock()
	defer s.runtimeRefsMu.Unlock()
	s.LLMGuardian = next
}

func (s *Server) currentLongTermMem() memory.VectorDB {
	return s.LongTermMem
}
