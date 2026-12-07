// Package stuhkreis holds the pure discussion logic of the Stuhkreis experiment: drawing a cast,
// the order of speakers, the transcript, the prompt of one turn and the validation of a model
// answer. It has no HTTP and no model access; the server package drives it.
package stuhkreis

import (
	"crypto/rand"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"math"
	"sync"
	"time"

	"aurago/internal/beyond"
)

const (
	// Seats is the number of personas in one discussion.
	Seats = 4
	// CastTTL is how long a drawn cast can be started.
	CastTTL = 10 * time.Minute
	// MaxMessageRunes is the longest accepted contribution.
	MaxMessageRunes = 600
	// RecentTurns is the number of contributions the prompt repeats.
	RecentTurns = 10
	// MaxTurnRunes is the per-contribution limit inside the prompt.
	MaxTurnRunes = 600
)

// ErrNotEnoughPersonas is returned when fewer than Seats personalities have a text.
var ErrNotEnoughPersonas = errors.New("stuhkreis: fewer than four personas have a personality text")

// Seat is one chair of the discussion.
type Seat struct {
	Seat    int    `json:"seat"`
	Persona string `json:"persona"`
	Name    string `json:"name"`
	Poster  string `json:"poster"`
}

// Cast is a drawn seating: four different personas in random order.
type Cast struct {
	ID    string `json:"cast_id"`
	Seats []Seat `json:"seats"`
}

// RandomSpeaker draws one of the seats with equal probability.
func (c Cast) RandomSpeaker() (Seat, error) {
	i, err := randBelow(rand.Reader, len(c.Seats))
	if err != nil {
		return Seat{}, err
	}
	return c.Seats[i], nil
}

// DrawCast picks Seats different personas in random order. Personas for which hasText reports no
// personality text are skipped. A nil reader means crypto/rand.
func DrawCast(hasText func(id string) bool, rnd io.Reader) (Cast, error) {
	if rnd == nil {
		rnd = rand.Reader
	}
	pool := make([]beyond.Persona, 0, len(beyond.Personas))
	for _, p := range beyond.Personas {
		if hasText == nil || hasText(p.ID) {
			pool = append(pool, p)
		}
	}
	if len(pool) < Seats {
		return Cast{}, ErrNotEnoughPersonas
	}
	for i := len(pool) - 1; i > 0; i-- {
		j, err := randBelow(rnd, i+1)
		if err != nil {
			return Cast{}, err
		}
		pool[i], pool[j] = pool[j], pool[i]
	}
	id, err := newID(rnd)
	if err != nil {
		return Cast{}, err
	}
	cast := Cast{ID: id, Seats: make([]Seat, 0, Seats)}
	for i, p := range pool[:Seats] {
		cast.Seats = append(cast.Seats, Seat{Seat: i, Persona: p.ID, Name: p.Name, Poster: p.Poster})
	}
	return cast, nil
}

// randBelow returns a uniformly distributed number in [0, n) without modulo bias.
func randBelow(rnd io.Reader, n int) (int, error) {
	if n <= 0 {
		return 0, fmt.Errorf("stuhkreis: invalid bound %d", n)
	}
	bound := uint64(n)
	limit := (math.MaxUint64 / bound) * bound // largest multiple of bound that fits into 64 bits
	var buf [8]byte
	for {
		if _, err := io.ReadFull(rnd, buf[:]); err != nil {
			return 0, err
		}
		if v := binary.BigEndian.Uint64(buf[:]); v < limit {
			return int(v % bound), nil
		}
	}
}

func newID(rnd io.Reader) (string, error) {
	var buf [16]byte
	if _, err := io.ReadFull(rnd, buf[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf[:]), nil
}

type castEntry struct {
	cast    Cast
	expires time.Time
}

// CastStore keeps drawn casts until they are started or expire. A nil clock means time.Now.
type CastStore struct {
	mu    sync.Mutex
	casts map[string]castEntry
	now   func() time.Time
}

// NewCastStore makes an empty store. A nil clock means time.Now.
func NewCastStore(now func() time.Time) *CastStore {
	if now == nil {
		now = time.Now
	}
	return &CastStore{casts: make(map[string]castEntry), now: now}
}

// Add stores a cast for CastTTL.
func (s *CastStore) Add(cast Cast) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sweepLocked()
	s.casts[cast.ID] = castEntry{cast: cast, expires: s.now().Add(CastTTL)}
}

// Peek returns a cast that is still valid without consuming it.
func (s *CastStore) Peek(id string) (Cast, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	entry, ok := s.casts[id]
	if !ok || !s.now().Before(entry.expires) {
		return Cast{}, false
	}
	return entry.cast, true
}

// Take returns a valid cast and removes it: a cast can be started once.
func (s *CastStore) Take(id string) (Cast, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	entry, ok := s.casts[id]
	if !ok || !s.now().Before(entry.expires) {
		return Cast{}, false
	}
	delete(s.casts, id)
	return entry.cast, true
}

// Len is the number of stored casts, expired ones included.
func (s *CastStore) Len() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return len(s.casts)
}

func (s *CastStore) sweepLocked() {
	now := s.now()
	for id, entry := range s.casts {
		if !now.Before(entry.expires) {
			delete(s.casts, id)
		}
	}
}

// Turn is one contribution of the transcript.
type Turn struct {
	Seat      int    `json:"seat"`
	Persona   string `json:"persona"`
	Name      string `json:"name"`
	Text      string `json:"text"`
	Mood      string `json:"mood"`
	Addressed string `json:"addressed"`
}

// Session is one discussion: the cast, the topic and the transcript so far.
type Session struct {
	Cast      Cast
	TopicID   string
	TopicText string
	Locale    string

	turns []Turn
	last  int // seat of the last speaker, -1 before the first contribution
}

// NewSession starts a discussion with the given cast and topic.
func NewSession(cast Cast, topicID, topicText, locale string) *Session {
	return &Session{Cast: cast, TopicID: topicID, TopicText: topicText, Locale: locale, last: -1}
}

// NextSeat gives each seat one contribution per round. An addressed participant who is still due
// takes precedence. Otherwise choose the next due seat clockwise.
func (s *Session) NextSeat(addressed string) int {
	n := len(s.Cast.Seats)
	if s.last < 0 || n < 2 {
		return 0
	}
	var spoken [Seats]bool
	for _, turn := range s.turns[len(s.turns)/n*n:] {
		spoken[turn.Seat] = true
	}
	if addressed != "" {
		for _, seat := range s.Cast.Seats {
			if seat.Name == addressed && seat.Seat != s.last && !spoken[seat.Seat] {
				return seat.Seat
			}
		}
	}
	for offset := 1; offset < n; offset++ {
		if seat := (s.last + offset) % n; !spoken[seat] {
			return seat
		}
	}
	return (s.last + 1) % n
}

// Add appends a contribution and remembers its speaker.
func (s *Session) Add(turn Turn) {
	s.turns = append(s.turns, turn)
	s.last = turn.Seat
}

// Turns returns the whole transcript, oldest first.
func (s *Session) Turns() []Turn {
	return append([]Turn(nil), s.turns...)
}

// Recent returns the last RecentTurns contributions, oldest first.
func (s *Session) Recent() []Turn {
	if len(s.turns) <= RecentTurns {
		return append([]Turn(nil), s.turns...)
	}
	return append([]Turn(nil), s.turns[len(s.turns)-RecentTurns:]...)
}

// Seat returns the seat with the given number.
func (s *Session) Seat(seat int) (Seat, bool) {
	for _, s := range s.Cast.Seats {
		if s.Seat == seat {
			return s, true
		}
	}
	return Seat{}, false
}

// Others returns the seats of the other participants in seat order.
func (s *Session) Others(seat int) []Seat {
	out := make([]Seat, 0, len(s.Cast.Seats))
	for _, s := range s.Cast.Seats {
		if s.Seat != seat {
			out = append(out, s)
		}
	}
	return out
}
