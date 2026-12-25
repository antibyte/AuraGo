package memory

import "sync"

// SessionTokenCounts holds exact cl100k_base counts only. The encoder is
// fixed for the process. A detached page cannot repopulate a cleared session.
type SessionTokenCounts struct {
	mu      sync.Mutex
	counts  map[[16]byte]int
	order   [256][16]byte
	next    int
	lastRun uint64 // guarded by sessionRuntimeMu
}

const maxTokenCountSessions = 64

// TokenCountsForRun returns a bounded page owned by this store. Only a
// registered, live session may acquire a page.
func (s *SQLiteMemory) TokenCountsForRun(sessionID string) *SessionTokenCounts {
	if s == nil || sessionID == "" {
		return nil
	}
	s.sessionRuntimeMu.Lock()
	defer s.sessionRuntimeMu.Unlock()
	if len(s.sessionRuns[sessionID]) == 0 || s.closingSessions[sessionID] != 0 {
		return nil
	}
	if page := s.sessionCounts[sessionID]; page != nil {
		page.lastRun = s.nextSessionRun
		return page
	}
	if s.sessionCounts == nil {
		s.sessionCounts = make(map[string]*SessionTokenCounts)
	}
	if len(s.sessionCounts) >= maxTokenCountSessions {
		var oldest string
		for id, page := range s.sessionCounts {
			if oldest == "" || page.lastRun < s.sessionCounts[oldest].lastRun {
				oldest = id
			}
		}
		delete(s.sessionCounts, oldest)
	}
	page := &SessionTokenCounts{counts: make(map[[16]byte]int), lastRun: s.nextSessionRun}
	s.sessionCounts[sessionID] = page
	return page
}

func (s *SQLiteMemory) clearSessionCounts(sessionID string) {
	s.sessionRuntimeMu.Lock()
	delete(s.sessionCounts, sessionID)
	s.sessionRuntimeMu.Unlock()
}

func (p *SessionTokenCounts) Lookup(key [16]byte) (int, bool) {
	if p == nil {
		return 0, false
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	n, ok := p.counts[key]
	return n, ok
}

func (p *SessionTokenCounts) StoreExact(key [16]byte, n int) {
	if p == nil {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if _, ok := p.counts[key]; ok {
		return
	}
	if len(p.counts) == len(p.order) {
		delete(p.counts, p.order[p.next])
	}
	p.order[p.next] = key
	p.next = (p.next + 1) % len(p.order)
	p.counts[key] = n
}
