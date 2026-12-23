package server

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/sync/singleflight"

	"aurago/internal/config"
	fb "aurago/internal/fritzbox"
)

const deluxeRoot = "/api/desktop/fritz-deluxe/"
const deluxeSecret = "fritzbox_deluxe_profile"
const deluxeCookie = "aurago_fritz_deluxe"

type deluxeProfile struct {
	Connection fb.Connection
	Router     string
	Mail       deluxeMailboxState
	Channels   []deluxeChannel
}

type deluxeSession struct {
	mu              sync.Mutex
	overviewReads   singleflight.Group
	readers         sync.WaitGroup
	profile         deluxeProfile
	generation      string
	box             *fb.Desktop
	expires, opened time.Time
	saved           bool
	busy            bool
	closed          bool
	ctx             context.Context
	cancel          context.CancelFunc
	streams         map[string]*deluxeStream
	cache           map[string]deluxeCache
}
type deluxeCache struct {
	data map[string]any
	at   time.Time
}
type deluxeRuntime struct {
	s         *Server
	mu        sync.Mutex
	connectMu sync.Mutex
	sessions  map[string]*deluxeSession
	wake      chan struct{}
}

func deluxeID() string { var id [20]byte; rand.Read(id[:]); return hex.EncodeToString(id[:]) }
func newDeluxeSession(ctx context.Context, p deluxeProfile, saved bool) *deluxeSession {
	ctx, cancel := context.WithCancel(ctx)
	return &deluxeSession{ctx: ctx, cancel: cancel, profile: p, saved: saved, generation: deluxeID(), expires: time.Now().Add(30 * time.Minute), streams: map[string]*deluxeStream{}, cache: map[string]deluxeCache{}}
}
func (d *deluxeSession) close() {
	d.cancel()
	d.mu.Lock()
	defer d.mu.Unlock()
	d.closed = true
	if d.box != nil {
		d.readers.Wait()
		d.box.Close()
	}
	for _, st := range d.streams {
		st.cancel()
	}
}
func (d *deluxeSession) open() error {
	if d.closed || d.ctx.Err() != nil {
		return context.Canceled
	}
	if d.box != nil && time.Since(d.opened) < 10*time.Minute {
		return nil
	}
	previousVersion := ""
	if d.box != nil {
		previousVersion = d.box.Info.SoftwareVersion
		d.readers.Wait()
		d.box.Close()
		d.box = nil
	}
	box, e := fb.OpenDesktop(d.ctx, d.profile.Connection)
	if e != nil {
		return e
	}
	id := fb.Fingerprint(box.Identity(), d.profile.Connection.Host, d.profile.Connection.Username)
	if d.profile.Router != "" && d.profile.Router != id {
		box.Close()
		return fb.ErrConflict
	}
	d.profile.Router = id
	if previousVersion != "" && previousVersion != box.Info.SoftwareVersion {
		d.generation = deluxeID()
	}
	d.box = box
	d.opened = time.Now()
	clear(d.cache)
	return nil
}
func (d *deluxeSession) persist(ctx context.Context, s *Server) error {
	if !d.saved {
		return ctx.Err()
	}
	if s.Vault == nil {
		return errors.New("vault unavailable")
	}
	data, e := json.Marshal(d.profile)
	if e != nil {
		return e
	}
	return publishDesktopResult(ctx, func() error {
		if d.ctx.Err() != nil {
			return context.Canceled
		}
		return s.Vault.WriteSecret(deluxeSecret, string(data))
	})
}

func newDeluxeRuntime(s *Server) *deluxeRuntime {
	rt := &deluxeRuntime{s: s, sessions: map[string]*deluxeSession{}, wake: make(chan struct{}, 1)}
	if s.integrationCtx != nil {
		go rt.run(s.integrationCtx)
	}
	return rt
}
func (rt *deluxeRuntime) context() context.Context {
	if rt.s.integrationCtx != nil {
		return rt.s.integrationCtx
	}
	return context.Background()
}
func (rt *deluxeRuntime) get(key string) *deluxeSession {
	rt.mu.Lock()
	defer rt.mu.Unlock()
	d := rt.sessions[key]
	if d == nil && key == "admin" && rt.s.Vault != nil {
		raw, _ := rt.s.Vault.ReadSecret(deluxeSecret)
		var p deluxeProfile
		if raw != "" && json.Unmarshal([]byte(raw), &p) == nil && p.Router != "" {
			for id, job := range p.Mail.Jobs {
				if job.State == "running" {
					job.State = "unknown"
					p.Mail.Jobs[id] = job
				}
			}
			d = newDeluxeSession(rt.context(), p, true)
			rt.sessions[key] = d
		}
	}
	if d != nil && !d.saved && time.Now().After(d.expires) {
		delete(rt.sessions, key)
		d.close()
		return nil
	}
	return d
}
func (rt *deluxeRuntime) run(ctx context.Context) {
	ticker := time.NewTicker(45 * time.Second)
	defer ticker.Stop()
	defer func() {
		rt.mu.Lock()
		defer rt.mu.Unlock()
		for _, d := range rt.sessions {
			d.close()
		}
	}()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		case <-rt.wake:
		}
		cfg := rt.s.ConfigSnapshot()
		rt.mu.Lock()
		for k, d := range rt.sessions {
			if cfg == nil || !cfg.VirtualDesktop.Enabled || cfg.Auth.Enabled != (k == "admin") || !d.saved && time.Now().After(d.expires) {
				delete(rt.sessions, k)
				d.close()
			}
		}
		rt.mu.Unlock()
		if cfg == nil || !cfg.VirtualDesktop.Enabled || cfg.VirtualDesktop.ReadOnly {
			continue
		}
		if cfg.Auth.Enabled {
			rt.get("admin")
		}
		rt.mu.Lock()
		var active []*deluxeSession
		for _, d := range rt.sessions {
			active = append(active, d)
		}
		rt.mu.Unlock()
		for _, d := range active {
			rt.syncMail(d)
		}
	}
}
func deluxeKey(r *http.Request, cfg *config.Config) string {
	if cfg.Auth.Enabled {
		return "admin"
	}
	if c, e := r.Cookie(deluxeCookie); e == nil && len(c.Value) == 40 {
		return c.Value
	}
	return ""
}
func deluxeJSON(w http.ResponseWriter, data any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(data)
}
func deluxeBody(w http.ResponseWriter, r *http.Request, v any) bool {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20))
	dec.DisallowUnknownFields()
	if dec.Decode(v) != nil {
		jsonError(w, "invalid", 400)
		return false
	}
	return true
}
func (rt *deluxeRuntime) connect(w http.ResponseWriter, r *http.Request, cfg *config.Config, key string) {
	var input struct {
		Host, Username, Password string
		HTTPS, Reuse, Save       bool
		Port, WebPort            int
	}
	if !deluxeBody(w, r, &input) {
		return
	}
	f := cfg.FritzBox
	conn := fb.Connection{Host: strings.TrimSpace(input.Host), Port: input.Port, WebPort: input.WebPort, Username: input.Username, Password: input.Password, HTTPS: input.HTTPS}
	if !cfg.Auth.Enabled {
		// Anonymous desktops may only authenticate to the configured router, using their own credentials.
		if input.Reuse || input.Save {
			jsonError(w, "forbidden", 403)
			return
		}
		conn.Host, conn.Port, conn.WebPort, conn.HTTPS = f.Host, f.Port, f.WebPort, f.HTTPS
		if conn.Host == "" {
			conn.Host = "fritz.box"
		}
	} else if input.Reuse {
		conn = fb.Connection{Host: f.Host, Port: f.Port, WebPort: f.WebPort, Username: f.Username, Password: f.Password, HTTPS: f.HTTPS, InsecureSkipVerify: f.InsecureSkipVerify}
		if conn.Password == "" && rt.s.Vault != nil {
			conn.Password, _ = rt.s.Vault.ReadSecret("fritzbox_password")
		}
	}
	// A slow, failed login must not block existing viewers or router reads.
	if !rt.connectMu.TryLock() {
		jsonError(w, "busy", 429)
		return
	}
	defer rt.connectMu.Unlock()
	rt.mu.Lock()
	full := len(rt.sessions) >= 8 && rt.sessions[key] == nil
	rt.mu.Unlock()
	if full {
		jsonError(w, "busy", 429)
		return
	}
	d := newDeluxeSession(rt.context(), deluxeProfile{Connection: conn}, input.Save)
	unbind := context.AfterFunc(r.Context(), d.cancel)
	e := d.open()
	unbind()
	if e != nil || r.Context().Err() != nil {
		d.close()
		jsonError(w, "connect_failed", 502)
		return
	}
	rt.mu.Lock()
	defer rt.mu.Unlock()
	old := rt.sessions[key]
	if old != nil {
		old.mu.Lock()
	}
	if d.saved {
		e = d.persist(r.Context(), rt.s)
	} else if old != nil && old.saved {
		e = publishDesktopResult(r.Context(), func() error { return rt.s.Vault.DeleteSecret(deluxeSecret) })
	}
	if old != nil {
		if e == nil {
			old.cancel()
		}
		old.mu.Unlock()
	}
	if e != nil {
		d.close()
		jsonError(w, "save_failed", 500)
		return
	}
	if old != nil {
		delete(rt.sessions, key)
		old.close()
	}
	if !cfg.Auth.Enabled {
		key = deluxeID()
		http.SetCookie(w, &http.Cookie{Name: deluxeCookie, Value: key, Path: deluxeRoot, HttpOnly: true, Secure: r.TLS != nil, SameSite: http.SameSiteStrictMode, MaxAge: 1800})
	}
	rt.sessions[key] = d
	select {
	case rt.wake <- struct{}{}:
	default:
	}
	deluxeJSON(w, map[string]any{"connected": true})
}
func (rt *deluxeRuntime) disconnect(w http.ResponseWriter, r *http.Request, key string, d *deluxeSession) {
	rt.mu.Lock()
	defer rt.mu.Unlock()
	if d == nil || rt.sessions[key] != d {
		jsonError(w, "conflict", 409)
		return
	}
	d.mu.Lock()
	if d.saved && publishDesktopResult(r.Context(), func() error { return rt.s.Vault.DeleteSecret(deluxeSecret) }) != nil {
		d.mu.Unlock()
		jsonError(w, "save_failed", 500)
		return
	}
	d.cancel()
	d.mu.Unlock()
	delete(rt.sessions, key)
	d.close()
	deluxeJSON(w, map[string]bool{"connected": false})
}

// overview is called with d.mu held. Only the four independent, read-only
// router requests may run outside the session lock. A close or client renewal
// waits for their transport use to finish before releasing the client.
func (d *deluxeSession) overview(path string, refresh bool) (map[string]any, error) {
	ttl := 20 * time.Second
	switch path {
	case "internet":
		ttl = 4 * time.Second
	case "mailboxes":
		ttl = 10 * time.Second
	case "wlan", "network":
	default:
		return nil, fb.ErrUnsupported
	}
	key := "overview/" + path
	item := d.cache[key]
	if refresh || item.data == nil || time.Since(item.at) >= ttl || item.data["revision"] != d.generation {
		box, revision := d.box, d.generation
		d.readers.Add(1)
		d.mu.Unlock()
		result, err, _ := d.overviewReads.Do(revision+":"+path, func() (any, error) {
			if path == "mailboxes" {
				boxes, err := box.Mailboxes()
				return map[string]any{"boxes": boxes}, err
			}
			return box.Overview(path)
		})
		// Finish the lease before taking the mutex needed by close/open.
		d.readers.Done()
		d.mu.Lock()
		if d.ctx.Err() != nil || d.box != box || revision != d.generation {
			return nil, fb.ErrConflict
		}
		if err != nil {
			return nil, err
		}
		item = deluxeCache{result.(map[string]any), time.Now()}
		item.data["revision"] = revision
		item.data["time"] = item.at
		d.cache[key] = item
	}
	if boxes, ok := item.data["boxes"].([]fb.Mailbox); ok {
		d.annotate(boxes)
	}
	return item.data, nil
}

func (rt *deluxeRuntime) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// This is an interactive browser surface. Never promote an agent bearer token.
	if r.Header.Get("Authorization") != "" || r.Header.Get("Sec-Fetch-Site") == "cross-site" || r.Method != "GET" && !sameOriginSIPBrowserRequest(r) {
		jsonError(w, "forbidden", 403)
		return
	}
	if !requireDesktopPermission(rt.s, w, r, desktopScopeAdmin) {
		return
	}
	cfg := rt.s.ConfigSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		jsonError(w, "desktop_disabled", 503)
		return
	}
	path := strings.TrimPrefix(r.URL.Path, deluxeRoot)
	key := deluxeKey(r, cfg)
	if r.Method == "POST" && path == "connect" {
		rt.connect(w, r, cfg, key)
		return
	}
	d := rt.get(key)
	if r.Method == "GET" && path == "status" {
		host := cfg.FritzBox.Host
		if host == "" {
			host = "fritz.box"
		}
		conn := fb.Connection{Host: host, HTTPS: cfg.FritzBox.HTTPS, WebPort: cfg.FritzBox.WebPort}
		canReuse := false
		if cfg.Auth.Enabled && cfg.FritzBox.Host != "" {
			canReuse = cfg.FritzBox.Password != ""
			if !canReuse && rt.s.Vault != nil {
				secret, _ := rt.s.Vault.ReadSecret("fritzbox_password")
				canReuse = secret != ""
			}
		}
		provider := cfg.Whisper.Provider
		if config.IsNano(cfg.Whisper.Mode) {
			provider = "Nano"
		}
		out := map[string]any{"host": host, "authenticated": cfg.Auth.Enabled, "reuse": canReuse, "provider": provider, "readonly": cfg.VirtualDesktop.ReadOnly, "connected": d != nil, "https": cfg.FritzBox.HTTPS}
		if d != nil {
			out["saved"] = d.saved
			conn = d.profile.Connection
		}
		out["web"] = conn.WebOrigin()
		deluxeJSON(w, out)
		return
	}
	if d == nil {
		jsonError(w, "login", 401)
		return
	}
	if r.Method == "POST" && path == "disconnect" {
		rt.disconnect(w, r, key, d)
		return
	}
	if strings.HasPrefix(path, "tv/sessions/") {
		d.serveStream(w, r, strings.TrimPrefix(path, "tv/sessions/"))
		return
	}
	d.mu.Lock()
	if r.Context().Err() != nil || d.ctx.Err() != nil {
		d.mu.Unlock()
		return
	}
	if e := d.open(); e != nil {
		d.mu.Unlock()
		jsonError(w, "connect_failed", 502)
		return
	}
	if r.Method == "POST" && (path == "tv/sessions" || path == "channels") {
		stream := d.tvCommand(w, r, cfg, rt.s, path)
		d.mu.Unlock()
		// Waiting for a keyframe must not block other viewers or router actions.
		if stream != nil {
			stream.publish(w, r, 15*time.Second)
		}
		return
	}
	defer d.mu.Unlock()
	if r.Method == "GET" {
		if r.URL.Query().Get("summary") == "1" {
			result, err := d.overview(path, r.URL.Query().Get("refresh") == "1")
			switch {
			case r.Context().Err() != nil || d.ctx.Err() != nil:
				return
			case errors.Is(err, fb.ErrConflict):
				jsonError(w, "conflict", 409)
			case errors.Is(err, fb.ErrUnsupported):
				jsonError(w, "unavailable", 404)
			case err != nil:
				jsonError(w, "unavailable", 502)
			default:
				deluxeJSON(w, result)
			}
			return
		}
		switch path {
		case "mailboxes":
			boxes, e := d.box.Mailboxes()
			if e != nil {
				jsonError(w, "unavailable", 502)
				return
			}
			d.annotate(boxes)
			deluxeJSON(w, map[string]any{"boxes": boxes, "revision": d.generation})
			return
		case "audio":
			i, e := strconv.Atoi(r.URL.Query().Get("box"))
			if e != nil {
				jsonError(w, "invalid", 400)
				return
			}
			wav, e := d.box.Audio(i, r.URL.Query().Get("id"))
			if e != nil {
				jsonError(w, "unavailable", 404)
				return
			}
			w.Header().Set("Content-Type", "audio/wav")
			http.ServeContent(w, r, "message.wav", time.Time{}, bytes.NewReader(wav))
			return
		case "channels":
			d.channels(w)
			return
		}
		item := d.cache[path]
		ttl := 20 * time.Second
		if path == "internet" || path == "tv" {
			ttl = 4 * time.Second
		}
		if item.data == nil || time.Since(item.at) > ttl || r.URL.Query().Get("refresh") == "1" {
			data, e := d.box.Section(path)
			if e != nil {
				jsonError(w, "unavailable", 404)
				return
			}
			item = deluxeCache{data, time.Now()}
			d.cache[path] = item
		}
		item.data["revision"] = d.generation
		item.data["time"] = item.at
		deluxeJSON(w, item.data)
		return
	}
	if r.Method != "POST" {
		jsonError(w, "method_not_allowed", 405)
		return
	}
	if path != "action" {
		jsonError(w, "unavailable", 404)
		return
	}
	var input struct {
		fb.Change
		Revision  string
		Confirmed bool
	}
	if !deluxeBody(w, r, &input) {
		return
	}
	if input.Revision != d.generation || !input.Confirmed || r.Context().Err() != nil {
		jsonError(w, "conflict", 409)
		return
	}
	d.generation = deluxeID()
	clear(d.cache)
	var e error
	if input.Action == "retry" {
		j, ok := d.profile.Mail.Jobs[input.Target]
		if !ok || j.State != "unknown" {
			jsonError(w, "conflict", 409)
			return
		}
		j.State = "waiting"
		d.profile.Mail.Jobs[input.Target] = j
		e = d.persist(r.Context(), rt.s)
		if e == nil {
			select {
			case rt.wake <- struct{}{}:
			default:
			}
		}
	} else {
		e = d.box.Change(input.Change)
		if e == nil && input.Action == "delete" {
			delete(d.profile.Mail.Jobs, input.Target)
			e = d.persist(r.Context(), rt.s)
		}
	}
	switch {
	case errors.Is(e, fb.ErrPending):
		deluxeJSON(w, map[string]any{"revision": d.generation, "pending": true})
	case errors.Is(e, fb.ErrConflict):
		jsonError(w, "conflict", 409)
	case errors.Is(e, fb.ErrUnsupported):
		jsonError(w, "unsupported", 422)
	case e != nil:
		jsonError(w, "unknown", 502)
	default:
		deluxeJSON(w, map[string]any{"revision": d.generation})
	}
}
