package aurasaga

import (
	"crypto/rand"
	"encoding/hex"
	"sync"
	"time"
)

const (
	textStoreMaxEntries = 256
	textStoreMaxAge     = 2 * time.Hour
)

// textEntry is one generated text kept for the narrator.
type textEntry struct {
	id         string
	story      string
	locale     string
	paragraphs []string
	at         time.Time
}

// TextStore keeps generated story text in memory for two hours, at most 256 entries, so the narrator
// can speak it by id. The oldest goes first. It is safe for concurrent use.
type TextStore struct {
	mu      sync.Mutex
	now     func() time.Time
	entries []*textEntry // oldest first
}

// NewTextStore makes an empty store. A nil clock means time.Now.
func NewTextStore(now func() time.Time) *TextStore {
	if now == nil {
		now = time.Now
	}
	return &TextStore{now: now}
}

func (s *TextStore) pruneLocked(now time.Time) {
	drop := 0
	for drop < len(s.entries) && now.Sub(s.entries[drop].at) >= textStoreMaxAge {
		drop++
	}
	if over := len(s.entries) - drop - textStoreMaxEntries; over > 0 {
		drop += over
	}
	if drop > 0 {
		s.entries = append([]*textEntry(nil), s.entries[drop:]...)
	}
}

// Put stores a copy of the paragraphs and returns its id: 32 hex characters from crypto/rand. It
// returns an empty id when the system has no randomness.
func (s *TextStore) Put(story, locale string, paragraphs []string) string {
	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return ""
	}
	id := hex.EncodeToString(raw[:])
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.now()
	s.entries = append(s.entries, &textEntry{id: id, story: story, locale: locale, paragraphs: append([]string(nil), paragraphs...), at: now})
	s.pruneLocked(now)
	return id
}

// Get returns a copy of what Put stored under id, or ok false for an unknown or expired id.
func (s *TextStore) Get(id string) (story, locale string, paragraphs []string, ok bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pruneLocked(s.now())
	for _, e := range s.entries {
		if e.id == id {
			return e.story, e.locale, append([]string(nil), e.paragraphs...), true
		}
	}
	return "", "", nil, false
}
