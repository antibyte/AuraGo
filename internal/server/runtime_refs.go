package server

import (
	"aurago/internal/memory"
	"aurago/internal/security"
)

// A config save, a provider save, an OAuth token and the end of the setup replace
// LLMGuardian and LongTermMem while requests, flows, bots and pollers read them.
// So read and write both fields only through the functions below.
//
// runtimeRefsMu is a leaf: nothing else is locked while it is held, so a reader may
// hold CfgMu, DesktopMu or no lock. Writers also hold CfgMu.
//
// An old guardian stays usable for a run that already holds it. An old memory store
// is closed; its operations answer with memory.ErrVectorDBClosed.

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
	s.runtimeRefsMu.RLock()
	defer s.runtimeRefsMu.RUnlock()
	return s.LongTermMem
}

func (s *Server) replaceLongTermMem(next memory.VectorDB) {
	s.runtimeRefsMu.Lock()
	defer s.runtimeRefsMu.Unlock()
	s.LongTermMem = next
}
