package stuhkreis

import (
	"bytes"
	"math/rand"
	"strings"
	"testing"
	"time"

	"aurago/internal/beyond"
)

func fixedCast() Cast {
	return Cast{ID: "c1", Seats: []Seat{
		{Seat: 0, Persona: "servant", Name: "Butler", Poster: "/img/personas/servant.png"},
		{Seat: 1, Persona: "neutral", Name: "Silver", Poster: "/img/personas/neutral.png"},
		{Seat: 2, Persona: "thinker", Name: "Professor", Poster: "/img/personas/thinker.png"},
		{Seat: 3, Persona: "punk", Name: "Punk", Poster: "/img/personas/punk.png"},
	}}
}

func TestDrawCastPicksFourDifferentPersonas(t *testing.T) {
	rnd := rand.New(rand.NewSource(42))
	seen := map[string]bool{}
	for i := 0; i < 200; i++ {
		cast, err := DrawCast(nil, rnd)
		if err != nil {
			t.Fatal(err)
		}
		if len(cast.Seats) != Seats {
			t.Fatalf("cast has %d seats, want %d", len(cast.Seats), Seats)
		}
		if len(cast.ID) != 32 {
			t.Fatalf("cast id %q has %d characters", cast.ID, len(cast.ID))
		}
		ids := map[string]bool{}
		for i, seat := range cast.Seats {
			if seat.Seat != i {
				t.Fatalf("seat %d has number %d", i, seat.Seat)
			}
			if ids[seat.Persona] {
				t.Fatalf("persona %s sits twice", seat.Persona)
			}
			ids[seat.Persona] = true
			p, ok := beyond.PersonaByID(seat.Persona)
			if !ok || p.Name != seat.Name || p.Poster != seat.Poster {
				t.Fatalf("seat %+v does not match the persona table", seat)
			}
			seen[seat.Persona] = true
		}
	}
	if len(seen) != len(beyond.Personas) {
		t.Fatalf("only %d of %d personas were ever drawn", len(seen), len(beyond.Personas))
	}
}

func TestDrawCastSkipsPersonasWithoutText(t *testing.T) {
	rnd := rand.New(rand.NewSource(7))
	allowed := map[string]bool{"servant": true, "neutral": true, "thinker": true, "punk": true}
	cast, err := DrawCast(func(id string) bool { return allowed[id] }, rnd)
	if err != nil {
		t.Fatal(err)
	}
	for _, seat := range cast.Seats {
		if !allowed[seat.Persona] {
			t.Fatalf("persona %s without a text was drawn", seat.Persona)
		}
	}
	// Fewer than four usable personas cannot fill the chairs.
	_, err = DrawCast(func(id string) bool { return id == "punk" }, rnd)
	if err != ErrNotEnoughPersonas {
		t.Fatalf("err = %v, want ErrNotEnoughPersonas", err)
	}
}

func TestDrawCastIsDeterministicForAFixedReader(t *testing.T) {
	first, err := DrawCast(nil, bytes.NewReader(bytes.Repeat([]byte{0x2a}, 512)))
	if err != nil {
		t.Fatal(err)
	}
	second, err := DrawCast(nil, bytes.NewReader(bytes.Repeat([]byte{0x2a}, 512)))
	if err != nil {
		t.Fatal(err)
	}
	if first.ID != second.ID {
		t.Fatalf("cast ids differ: %s vs %s", first.ID, second.ID)
	}
	for i := range first.Seats {
		if first.Seats[i] != second.Seats[i] {
			t.Fatalf("seat %d differs: %+v vs %+v", i, first.Seats[i], second.Seats[i])
		}
	}
}

func TestDrawCastFailsOnAShortReader(t *testing.T) {
	if _, err := DrawCast(nil, bytes.NewReader([]byte{1, 2, 3})); err == nil {
		t.Fatal("a reader that runs dry must fail the draw")
	}
}

func TestCastStoreHoldsAndConsumes(t *testing.T) {
	now := time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC)
	store := NewCastStore(func() time.Time { return now })
	cast := fixedCast()
	store.Add(cast)

	if got, ok := store.Peek(cast.ID); !ok || got.ID != cast.ID {
		t.Fatalf("Peek = %+v (%v)", got, ok)
	}
	if got, ok := store.Peek("unknown"); ok || got.ID != "" {
		t.Fatal("Peek accepted an unknown id")
	}
	now = now.Add(CastTTL + time.Second)
	if _, ok := store.Peek(cast.ID); ok {
		t.Fatal("an expired cast is still valid")
	}
	if _, ok := store.Take(cast.ID); ok {
		t.Fatal("an expired cast was taken")
	}

	now = now.Add(-2 * CastTTL)
	store.Add(cast)
	if _, ok := store.Take(cast.ID); !ok {
		t.Fatal("Take refused a fresh cast")
	}
	if _, ok := store.Take(cast.ID); ok {
		t.Fatal("a cast was taken twice")
	}
	if store.Len() != 0 {
		t.Fatalf("store still holds %d casts", store.Len())
	}
}

func TestSessionSpeakerOrder(t *testing.T) {
	s := NewSession(fixedCast(), "1", "topic", "de")
	if seat := s.NextSeat(""); seat != 0 {
		t.Fatalf("first speaker = %d, want 0", seat)
	}
	s.Add(Turn{Seat: 0, Name: "Butler", Text: "a"})
	if seat := s.NextSeat(""); seat != 1 {
		t.Fatalf("second speaker = %d, want 1", seat)
	}
	s.Add(Turn{Seat: 1, Name: "Silver", Text: "b"})
	// An addressed person speaks next.
	if seat := s.NextSeat("Punk"); seat != 3 {
		t.Fatalf("addressed speaker = %d, want 3", seat)
	}
	s.Add(Turn{Seat: 3, Name: "Punk", Text: "c"})
	// Addressing the previous speaker falls back to the seat order.
	if seat := s.NextSeat("Punk"); seat != 0 {
		t.Fatalf("addressed previous speaker = %d, want 0", seat)
	}
	// An unknown name falls back to the seat order as well.
	if seat := s.NextSeat("Nobody"); seat != 0 {
		t.Fatalf("unknown address = %d, want 0", seat)
	}
	// The order wraps around.
	s.Add(Turn{Seat: 0, Name: "Butler", Text: "d"})
	s.Add(Turn{Seat: 1, Name: "Silver", Text: "e"})
	s.Add(Turn{Seat: 2, Name: "Professor", Text: "f"})
	if seat := s.NextSeat(""); seat != 3 {
		t.Fatalf("speaker after seat 2 = %d, want 3", seat)
	}
}

func TestSessionNobodySpeaksTwiceInARow(t *testing.T) {
	s := NewSession(fixedCast(), "1", "topic", "de")
	last := -1
	for i := 0; i < 40; i++ {
		addressed := []string{"", "Butler", "Silver", "Professor", "Punk"}[i%5]
		seat := s.NextSeat(addressed)
		if seat == last {
			t.Fatalf("step %d: seat %d speaks twice in a row", i, seat)
		}
		name, ok := s.Seat(seat)
		if !ok {
			t.Fatalf("step %d: unknown seat %d", i, seat)
		}
		s.Add(Turn{Seat: seat, Name: name.Name, Text: "x"})
		last = seat
	}
}

func TestSessionTranscript(t *testing.T) {
	s := NewSession(fixedCast(), "1", "topic", "de")
	for i := 0; i < RecentTurns+5; i++ {
		s.Add(Turn{Seat: i % Seats, Name: "X", Text: strings.Repeat("a", i)})
	}
	if got := len(s.Turns()); got != RecentTurns+5 {
		t.Fatalf("transcript has %d turns", got)
	}
	recent := s.Recent()
	if len(recent) != RecentTurns {
		t.Fatalf("recent has %d turns, want %d", len(recent), RecentTurns)
	}
	if recent[0].Text != strings.Repeat("a", 5) || recent[len(recent)-1].Text != strings.Repeat("a", RecentTurns+4) {
		t.Fatalf("recent is not the tail of the transcript: %+v", recent)
	}
	// The copy must not write through to the session.
	recent[0].Text = "changed"
	if s.Recent()[0].Text == "changed" {
		t.Fatal("Recent returned the internal slice")
	}
	if seat, ok := s.Seat(2); !ok || seat.Name != "Professor" {
		t.Fatalf("Seat(2) = %+v (%v)", seat, ok)
	}
	if _, ok := s.Seat(9); ok {
		t.Fatal("Seat(9) exists")
	}
	others := s.Others(1)
	if len(others) != Seats-1 {
		t.Fatalf("others = %+v", others)
	}
	for _, other := range others {
		if other.Seat == 1 {
			t.Fatal("Others returned the speaker itself")
		}
	}
}
