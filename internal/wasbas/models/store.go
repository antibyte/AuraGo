package models

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"

	"aurago/internal/security"
)

// Fetcher opens the body of a download. A nil Fetcher in NewStore means the
// public HTTP client.
type Fetcher func(ctx context.Context, url string) (io.ReadCloser, error)

// Status is the state of one model in the store.
type Status struct {
	Name   string `json:"name"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
	State  string `json:"state"` // missing | downloading | ready | failed
	Loaded int64  `json:"loaded"`
	Reason string `json:"reason,omitempty"` // network | checksum | io
}

// Error is a failed download with its reason.
type Error struct{ Reason string }

func (e *Error) Error() string { return "wasbas model download failed: " + e.Reason }

type verifyKey struct {
	size  int64
	mtime time.Time
}

type flight struct {
	done   chan struct{}
	err    error
	loaded int64
}

// Store keeps verified model files in one directory.
type Store struct {
	dir    string
	fetch  Fetcher
	lookup func(string) (Model, bool)

	mu       sync.Mutex
	verified map[string]verifyKey
	flights  map[string]*flight
	failed   map[string]string
}

// NewStore creates a store below dir (<DataDir>/wasbas-models).
func NewStore(dir string, fetch Fetcher) *Store {
	if fetch == nil {
		fetch = publicFetch
	}
	return &Store{
		dir:      dir,
		fetch:    fetch,
		lookup:   Lookup,
		verified: map[string]verifyKey{},
		flights:  map[string]*flight{},
		failed:   map[string]string{},
	}
}

func publicFetch(ctx context.Context, url string) (io.ReadCloser, error) {
	req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	if err != nil {
		return nil, err
	}
	resp, err := security.NewPublicHTTPClient(30 * time.Minute).Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != 200 {
		resp.Body.Close()
		return nil, fmt.Errorf("status %d", resp.StatusCode)
	}
	return resp.Body, nil
}

func (s *Store) path(m Model) string { return filepath.Join(s.dir, filepath.Base(m.File)) }

// ready reports whether the file of m exists with the pinned size and hash.
func (s *Store) ready(m Model) bool {
	p := s.path(m)
	st, err := os.Stat(p)
	if err != nil || !st.Mode().IsRegular() || st.Size() != m.Size {
		return false
	}
	key := verifyKey{st.Size(), st.ModTime()}
	s.mu.Lock()
	cached, ok := s.verified[m.Name]
	s.mu.Unlock()
	if ok && cached == key {
		return true
	}
	f, err := os.Open(p)
	if err != nil {
		return false
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil || hex.EncodeToString(h.Sum(nil)) != m.SHA256 {
		return false
	}
	s.mu.Lock()
	s.verified[m.Name] = key
	s.mu.Unlock()
	return true
}

// Status reports the state of one model. An unknown name is "missing".
func (s *Store) Status(name string) Status {
	m, ok := s.lookup(name)
	if !ok {
		return Status{Name: name, State: "missing"}
	}
	st := Status{Name: m.Name, Size: m.Size, SHA256: m.SHA256, State: "missing"}
	s.mu.Lock()
	fl := s.flights[name]
	reason := s.failed[name]
	if fl != nil {
		st.State, st.Loaded = "downloading", fl.loaded
	}
	s.mu.Unlock()
	switch {
	case fl != nil:
	case s.ready(m):
		st.State, st.Loaded = "ready", m.Size
	case reason != "":
		st.State, st.Reason = "failed", reason
	}
	return st
}

// StatusAll reports every catalogue model in catalogue order.
func (s *Store) StatusAll() []Status {
	out := []Status{}
	for _, m := range Catalog() {
		out = append(out, s.Status(m.Name))
	}
	return out
}

// claim registers a download for m. It returns the flight and whether the
// caller owns it; a ready model returns a nil flight.
func (s *Store) claim(m Model) (*flight, bool) {
	s.mu.Lock()
	if fl := s.flights[m.Name]; fl != nil {
		s.mu.Unlock()
		return fl, false
	}
	s.mu.Unlock()
	if s.ready(m) {
		return nil, false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if fl := s.flights[m.Name]; fl != nil {
		return fl, false
	}
	fl := &flight{done: make(chan struct{})}
	s.flights[m.Name] = fl
	delete(s.failed, m.Name)
	return fl, true
}

// run performs the download of an owned flight and records the outcome.
func (s *Store) run(ctx context.Context, m Model, fl *flight, progress func(loaded int64)) error {
	err := s.download(ctx, m, func(n int64) {
		s.mu.Lock()
		fl.loaded = n
		s.mu.Unlock()
		if progress != nil {
			progress(n)
		}
	})
	s.mu.Lock()
	fl.err = err
	if err != nil {
		reason := "io"
		var e *Error
		if errors.As(err, &e) {
			reason = e.Reason
		}
		s.failed[m.Name] = reason
	}
	delete(s.flights, m.Name)
	s.mu.Unlock()
	close(fl.done)
	return err
}

// Start runs the download in the background. It returns false when the model
// is unknown, already downloading or already ready.
func (s *Store) Start(name string) bool {
	m, ok := s.lookup(name)
	if !ok {
		return false
	}
	fl, owner := s.claim(m)
	if !owner {
		return false
	}
	go s.run(context.Background(), m, fl, nil)
	return true
}

// Ensure makes the model ready, downloading it when needed. At most one
// download per name runs; later callers wait for it.
func (s *Store) Ensure(ctx context.Context, name string, progress func(loaded int64)) error {
	m, ok := s.lookup(name)
	if !ok {
		return errors.New("unknown model")
	}
	fl, owner := s.claim(m)
	if fl == nil {
		return nil
	}
	if owner {
		return s.run(ctx, m, fl, progress)
	}
	select {
	case <-fl.done:
		return fl.err
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (s *Store) download(ctx context.Context, m Model, progress func(int64)) error {
	if err := os.MkdirAll(s.dir, 0o755); err != nil {
		return &Error{"io"}
	}
	body, err := s.fetch(ctx, URL(m))
	if err != nil {
		return &Error{"network"}
	}
	defer body.Close()
	final := s.path(m)
	part := final + ".part"
	f, err := os.OpenFile(part, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o644)
	if err != nil {
		return &Error{"io"}
	}
	h := sha256.New()
	var total int64
	buf := make([]byte, 256<<10)
	var fail *Error
	for fail == nil {
		n, rerr := body.Read(buf)
		if n > 0 {
			total += int64(n)
			if total > m.Size { // the catalogue size + 1 byte is the limit
				fail = &Error{"io"}
				break
			}
			if _, werr := f.Write(buf[:n]); werr != nil {
				fail = &Error{"io"}
				break
			}
			h.Write(buf[:n])
			progress(total)
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			fail = &Error{"network"}
		}
	}
	if cerr := f.Close(); cerr != nil && fail == nil {
		fail = &Error{"io"}
	}
	if fail == nil && (total != m.Size || hex.EncodeToString(h.Sum(nil)) != m.SHA256) {
		fail = &Error{"checksum"}
	}
	if fail != nil {
		os.Remove(part)
		return fail
	}
	if err := os.Rename(part, final); err != nil {
		os.Remove(part)
		return &Error{"io"}
	}
	return nil
}

// Open opens the file of a verified ready model.
func (s *Store) Open(name string) (*os.File, error) {
	m, ok := s.lookup(name)
	if !ok || !s.ready(m) {
		return nil, os.ErrNotExist
	}
	return os.Open(s.path(m))
}
