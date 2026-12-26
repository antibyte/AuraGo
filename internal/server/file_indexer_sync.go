package server

import "aurago/internal/services"

func (s *Server) attachFileKGSyncer() {
	if s == nil {
		return
	}
	fi := s.fileIndexer()
	if fi == nil {
		return
	}
	longTermMem := s.currentLongTermMem()
	if s.Cfg == nil || s.ShortTermMem == nil || longTermMem == nil || s.KG == nil {
		return
	}
	fi.SetKGSyncer(services.NewFileKGSyncer(
		s.Cfg,
		s.Logger,
		s.LLMClient,
		longTermMem,
		s.ShortTermMem,
		s.KG,
	))
}
