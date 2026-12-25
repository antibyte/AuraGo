package server

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"slices"
	"sync"
	"time"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/service"
)

const (
	wasbasBuildTTL     = 2 * time.Minute
	wasbasBuildBytes   = 16 << 20
	wasbasBuildEntries = 32
)

// wasbasBuildScope runs after wasbasAllow. Never treat a client-supplied
// partition as credentials or let it select a signed session's entries.
func wasbasBuildScope(s *Server, r *http.Request) ([32]byte, bool) {
	if token, bearer := bearerCredential(r.Header.Get("Authorization")); bearer {
		return sha256.Sum256([]byte("bearer\x00" + token)), true
	}
	if s != nil {
		s.CfgMu.RLock()
		enabled := s.Cfg != nil && s.Cfg.Auth.Enabled
		s.CfgMu.RUnlock()
		if enabled {
			if cookie, err := r.Cookie(sessionCookieName); err == nil {
				return sha256.Sum256([]byte("session\x00" + sessionNonce(cookie.Value))), true
			}
			return [32]byte{}, false
		}
	}
	// Without login the IDE generates a fresh random partition per window.
	if client := r.Header.Get("X-WasBas-Client"); len(client) == 32 {
		if _, err := hex.DecodeString(client); err == nil {
			return sha256.Sum256([]byte("window\x00" + client)), true
		}
	}
	return [32]byte{}, false
}

// service.Project has validated and sorted all paths, including wasbas.json.
// Length-prefix exact contents so file boundaries and embedded NULs are unambiguous.
func wasbasBuildKey(scope [32]byte, p *project.Project, profile ir.Profile, simd bool) [32]byte {
	h := sha256.New()
	h.Write(scope[:])
	flags := []byte{byte(profile), 0}
	if simd {
		flags[1] = 1
	}
	h.Write(flags)
	part := func(text string) {
		var n [8]byte
		binary.LittleEndian.PutUint64(n[:], uint64(len(text)))
		h.Write(n[:])
		io.WriteString(h, text)
	}
	part(p.Entry)
	for _, f := range p.Files {
		part(f.Path)
		part(f.Text)
	}
	var key [32]byte
	h.Sum(key[:0])
	return key
}

// One cache per registered build handler. Only immutable response bytes
// survive completion. Never retain a source file set, IR graph or host state.
type wasbasBuildCache struct {
	mu     sync.Mutex
	active map[[32]byte]*wasbasBuildFlight
	recent []*wasbasBuildEntry // least recently used first
	bytes  int
	build  func(context.Context, *project.Project, ir.Profile, bool) service.BuildResponse
}

type wasbasBuildEntry struct {
	key     [32]byte
	body    []byte
	expires time.Time
	timer   *time.Timer
}

type wasbasBuildFlight struct {
	cancel  context.CancelFunc
	waiters int
	done    chan struct{}
	body    []byte
	ok      bool
}

func newWasBasBuildCache() *wasbasBuildCache {
	return &wasbasBuildCache{active: make(map[[32]byte]*wasbasBuildFlight), build: service.BuildTarget}
}

func (c *wasbasBuildCache) remove(i int) {
	e := c.recent[i]
	e.timer.Stop()
	c.bytes -= cap(e.body)
	c.recent = slices.Delete(c.recent, i, i+1)
}

func (c *wasbasBuildCache) remember(key [32]byte, body []byte) {
	if cap(body) > wasbasBuildBytes {
		return
	}
	for len(c.recent) >= wasbasBuildEntries || c.bytes+cap(body) > wasbasBuildBytes {
		c.remove(0)
	}
	e := &wasbasBuildEntry{key: key, body: body, expires: time.Now().Add(wasbasBuildTTL)}
	// Release bytes even when no further requests arrive.
	e.timer = time.AfterFunc(wasbasBuildTTL, func() {
		c.mu.Lock()
		defer c.mu.Unlock()
		if i := slices.Index(c.recent, e); i >= 0 {
			c.remove(i)
		}
	})
	c.recent = append(c.recent, e)
	c.bytes += cap(body)
}

func (c *wasbasBuildCache) response(ctx context.Context, scope [32]byte, p *project.Project, profile ir.Profile, simd bool) []byte {
	if ctx.Err() != nil {
		return nil
	}
	key := wasbasBuildKey(scope, p, profile, simd)
	c.mu.Lock()
	for i, e := range c.recent {
		if e.key == key {
			if time.Now().Before(e.expires) {
				c.recent = append(slices.Delete(c.recent, i, i+1), e)
				c.mu.Unlock()
				return e.body
			}
			c.remove(i)
			break
		}
	}
	f := c.active[key]
	if f == nil {
		// Limit shared bookkeeping independently of the compiler's own slot gate.
		if len(c.active) >= wasbasBuildEntries {
			c.mu.Unlock()
			body, _ := json.Marshal(c.build(ctx, p, profile, simd))
			return body
		}
		// The compiler owns its own budget (compiler.Deadline, more for large projects), including queue time.
		// The first HTTP request can go away while another still needs the build.
		work, cancel := context.WithCancel(context.Background())
		f = &wasbasBuildFlight{done: make(chan struct{}), cancel: cancel}
		c.active[key] = f
		go func() {
			defer close(f.done)
			defer cancel()
			// This goroutine runs outside net/http's panic recovery. Fail the
			// response without retaining a partial result or any source detail.
			defer func() {
				if recover() != nil {
					f.body, f.ok = nil, false
				}
			}()
			result := c.build(work, p, profile, simd)
			if work.Err() == nil {
				f.body, _ = json.Marshal(result)
				f.ok = result.OK && len(f.body) > 0
			}
		}()
	}
	f.waiters++
	c.mu.Unlock()

	select {
	case <-ctx.Done():
	case <-f.done:
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	f.waiters--
	if ctx.Err() != nil {
		if f.waiters == 0 && c.active[key] == f {
			delete(c.active, key)
			f.cancel()
		}
		return nil
	}
	// Only the first live waiter publishes. A late cancellation must never
	// remove another flight for the same key.
	if c.active[key] == f {
		delete(c.active, key)
		if f.ok {
			c.remember(key, f.body)
		}
	}
	return f.body
}
