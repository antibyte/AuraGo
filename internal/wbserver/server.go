package wbserver

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"aurago/internal/wbapp"
)

type Handler struct {
	cfg                           Config
	app                           *wbapp.Package
	dir                           string
	db                            *sql.DB
	mu                            sync.Mutex
	sessions                      map[string]*session
	minute                        int64
	rates                         map[string]int
	slots, hashSlots, socketSlots chan struct{}
}

func New(c Config, p *wbapp.Package, dir string) (*Handler, error) {
	if e := c.Validate(p); e != nil {
		return nil, e
	}
	db, e := openState(dir)
	if e != nil {
		return nil, e
	}
	h := &Handler{cfg: c, app: p, dir: dir, db: db, sessions: map[string]*session{}, slots: make(chan struct{}, 16), hashSlots: make(chan struct{}, 2), socketSlots: make(chan struct{}, 32)}
	return h, nil
}
func (h *Handler) Close() {
	h.mu.Lock()
	defer h.mu.Unlock()
	for k := range h.sessions {
		h.removeLocked(k)
	}
	h.db.Close()
}
func (h *Handler) admit(id string, n int) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	now := time.Now()
	minute := now.Unix() / 60
	if h.minute != minute {
		h.minute = minute
		h.rates = map[string]int{}
		for key, s := range h.sessions {
			if !s.expires.After(now) {
				h.removeLocked(key)
			}
		}
	}
	if len(h.rates) >= 8192 || h.rates[id] >= n {
		return false
	}
	h.rates[id]++
	return true
}
func send(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}

const loginPage = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>WasBas · Sign in</title>
<style>body{background:#121822;color:#f6fafc;font:16px system-ui;margin:0;display:grid;place-items:center;min-height:100vh}main{width:min(330px,80vw);border:1px solid #415267;border-radius:20px;padding:32px;background:#1a2534}form,label{display:grid;gap:12px}input,button{padding:12px;border:1px solid #506079;border-radius:8px;color:inherit;background:#101721;font:inherit}button{background:#99e7ce;color:#122433;cursor:pointer;margin-top:12px}</style>
<main><h1>WasBas</h1><form action="/wb/login" method="post"><label>Username<input name="name" autocomplete="username" required></label><label>Password<input type="password" name="password" required autocomplete="current-password"></label><button>Sign in</button></form>`

func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	head := w.Header()
	head.Set("Cache-Control", "private, no-store")
	// Same-origin form posts need the exact Origin for CSRF validation.
	head.Set("Referrer-Policy", "same-origin")
	head.Set("X-Content-Type-Options", "nosniff")
	head.Set("X-Frame-Options", "DENY")
	head.Set("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; frame-src about:; connect-src 'self' https: wss: blob: data:; media-src blob: data:; img-src blob: data:; worker-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
	cfg := h.cfg.Server
	ip, _, e := net.SplitHostPort(r.RemoteAddr)
	if e != nil || net.ParseIP(ip) == nil {
		w.WriteHeader(403)
		return
	}
	if cfg.Proxy != "" {
		if ip != cfg.Proxy || r.Header.Get("X-Forwarded-Proto") != "https" || net.ParseIP(r.Header.Get("X-Forwarded-For")) == nil {
			w.WriteHeader(403)
			return
		}
		ip = net.ParseIP(r.Header.Get("X-Forwarded-For")).String()
	}
	scheme := "http://"
	if r.TLS != nil || cfg.Proxy != "" {
		scheme = "https://"
		head.Set("Strict-Transport-Security", "max-age=31536000")
	}
	if scheme+r.Host != cfg.Origin || !h.admit("ip:"+ip, 600) {
		http.Error(w, "request rejected", 403)
		return
	}
	select {
	case h.slots <- struct{}{}:
		defer func() { <-h.slots }()
	default:
		http.Error(w, "busy", 503)
		return
	}
	if strings.HasPrefix(r.URL.Path, "/hooks/") && r.Method == "POST" {
		h.hook(w, r, ip)
		return
	}
	if r.Method != "GET" && r.Method != "HEAD" && r.Header.Get("Origin") != cfg.Origin {
		w.WriteHeader(403)
		return
	}
	if r.Method == "POST" && r.URL.Path == "/wb/login" {
		h.login(w, r, ip)
		return
	}
	session := h.identity(r)
	if (r.URL.Path == "/" || r.URL.Path == "/login") && r.Method == "GET" {
		head.Set("Content-Type", "text/html; charset=utf-8")
		if session == nil || r.URL.Path == "/login" {
			io.WriteString(w, loginPage)
			if cfg.Guests {
				io.WriteString(w, `<form action="/wb/login" method="post"><button name="guest" value="1">Continue as guest</button></form>`)
			}
			io.WriteString(w, "</main></html>")
			return
		}
		w.Write(h.app.Page)
		return
	}
	if session == nil {
		w.WriteHeader(401)
		return
	}
	if (r.Method == http.MethodGet || r.Method == http.MethodHead) && strings.HasPrefix(r.URL.Path, "/wb/models/") {
		h.serveModel(w, r)
		return
	}
	if (r.Method == http.MethodGet || r.Method == http.MethodHead) && strings.HasPrefix(r.URL.Path, "/wb/speech/") {
		h.serveSpeech(w, r)
		return
	}
	if r.Method == "GET" && r.URL.Path == "/wb/info" {
		send(w, struct {
			wbapp.Info
			Token string `json:"token"`
		}{h.info(session), session.csrf})
		return
	}
	if r.Method == "GET" && strings.HasPrefix(r.URL.Path, "/rooms/") {
		h.upgrade(w, r, session, ip)
		return
	}
	if r.Method != "POST" || r.Header.Get("X-WasBas-CSRF") != session.csrf {
		w.WriteHeader(403)
		return
	}
	if r.URL.Path == "/wb/logout" {
		c, _ := r.Cookie(h.cookieName())
		h.mu.Lock()
		h.removeLocked(c.Value)
		h.mu.Unlock()
		http.SetCookie(w, &http.Cookie{Name: h.cookieName(), Path: "/", MaxAge: -1, Secure: h.cookieName() == "__Host-wasbas", HttpOnly: true})
		w.WriteHeader(204)
		return
	}
	if !h.admit("session:"+session.csrf, 360) {
		w.WriteHeader(429)
		return
	}
	var q wbapp.Request
	if r.URL.Path == "/wb/call" {
		d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20))
		d.DisallowUnknownFields()
		if d.Decode(&q) != nil || d.Decode(&struct{}{}) != io.EOF {
			w.WriteHeader(400)
			return
		}
	} else if strings.HasPrefix(r.URL.Path, "/api/") {
		data, e := io.ReadAll(http.MaxBytesReader(w, r.Body, 65536))
		if e != nil {
			w.WriteHeader(413)
			return
		}
		q = wbapp.Request{Op: "server_call", Args: []string{strings.TrimPrefix(r.URL.Path, "/api/"), string(data)}}
	} else {
		w.WriteHeader(404)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	var reply wbapp.Reply
	if q.Op == "server_call" && q.Capability() == "server" {
		reply = h.action(ctx, session, ip, q.Args[0], q.Args[1], false)
	} else {
		reply = h.call(ctx, session, ip, "", q)
	}
	if reply.Error != "" {
		slog.Warn("WasBas request refused", "capability", q.Capability(), "code", reply.Error)
	}
	send(w, reply)
}

// serveModel serves one AI model file of the loaded pack. Only names that are
// keys of the pack's Models are served; the bytes are a slice of the archive
// and are never copied. The long write deadline keeps the server's general
// write timeout from cutting a slow transfer.
func (h *Handler) serveModel(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(r.URL.Path, "/wb/models/")
	data, ok := h.app.Models[name]
	pin, pinOK := wbapp.ModelLookup(name)
	if !ok || !pinOK {
		http.NotFound(w, r)
		return
	}
	// Not every ResponseWriter supports deadlines (tests); ignore that error.
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(10 * time.Minute))
	head := w.Header()
	head.Set("Content-Type", "application/octet-stream")
	head.Set("Cache-Control", "no-store")
	head.Set("X-Content-Type-Options", "nosniff")
	head.Set("ETag", `"`+pin.SHA256+`"`)
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(data))
}

// serveSpeech serves one Phonon file of the loaded pack (speech P3): a model
// file or voices/<id>.safetensors. Only keys of the pack's Speech are served,
// as zero-copy slices of the archive, like serveModel.
func (h *Handler) serveSpeech(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(r.URL.Path, "/wb/speech/")
	data, ok := h.app.Speech[name]
	pin, pinOK := wbapp.SpeechPin(name)
	if !ok || !pinOK {
		http.NotFound(w, r)
		return
	}
	// Not every ResponseWriter supports deadlines (tests); ignore that error.
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(10 * time.Minute))
	head := w.Header()
	head.Set("Content-Type", "application/octet-stream")
	head.Set("Cache-Control", "no-store")
	head.Set("X-Content-Type-Options", "nosniff")
	head.Set("ETag", `"`+pin.SHA256+`"`)
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(data))
}

func (h *Handler) info(s *session) wbapp.Info {
	caps := h.cfg.grants()
	if s.role == "guest" {
		caps = nil
		if len(h.cfg.Services.Public) > 0 {
			caps = []string{"server"}
		}
	}
	return wbapp.Info{Mode: "backend", Role: s.role, User: s.name, Capabilities: caps}
}
func (h *Handler) action(ctx context.Context, s *session, ip, name, payload string, trusted bool) wbapp.Reply {
	cfg := h.cfg.Services
	a, exists := h.app.Actions[name]
	if !exists || !cfg.Functions || !trusted && !slices.Contains(cfg.Public, name) && !(s.role == "user" && slices.Contains(cfg.Actions, name)) {
		return wbapp.Fail("denied")
	}
	if !h.admit("action:"+name+":"+ip, 60) {
		return wbapp.Fail("limit")
	}
	info := h.info(s)
	info.Capabilities = h.cfg.grants()
	if cfg.Websockets {
		info.Capabilities = append(info.Capabilities, "channels.broadcast")
	}
	return a.Run(ctx, info, payload, func(ctx context.Context, q wbapp.Request) wbapp.Reply { return h.call(ctx, s, ip, name, q) })
}
func (h *Handler) call(ctx context.Context, s *session, ip, action string, q wbapp.Request) wbapp.Reply {
	cap := q.Capability()
	if cap == "" || s.role != "user" && action == "" || ctx.Err() != nil {
		return wbapp.Fail("denied")
	}
	if cap == "channels.broadcast" && action != "" && h.cfg.Services.Websockets {
		return h.broadcast(q.Args[0], q.Args[1])
	}
	grants := h.cfg.grants()
	if !slices.Contains(grants, cap) {
		return wbapp.Fail("denied")
	}
	if strings.HasPrefix(cap, "files.") || strings.HasPrefix(cap, "database.") {
		id := "user-" + wbapp.Digest([]byte(s.storageID))
		if action != "" {
			id = "shared"
		}
		dir := filepath.Join(h.dir, id)
		if os.MkdirAll(dir, 0700) != nil {
			return wbapp.Fail("storage_failed")
		}
		store := wbapp.Store{Dir: dir, Assets: h.app.Assets, Schema: h.app.Schema, Allow: func(c string) bool {
			return slices.Contains(grants, c) && (action == "" || slices.Contains(h.app.Actions[action].Grants, c))
		}, MaxFile: h.cfg.Files.MaxFile, MaxDB: h.cfg.Database.MaxDB, MaxTotal: h.cfg.Files.MaxTotal}
		return store.Do(ctx, q)
	}
	switch cap {
	case "agent", "decisions":
		model := h.cfg.LLM
		if cap == "decisions" {
			model = h.cfg.Decisions
		}
		if !h.reserve(ctx, model, q.Op, s.name, ip, action) {
			return wbapp.Fail("quota")
		}
		slog.Info("WasBas inference reserved", "operation", q.Op)
		return model.ask(ctx, q)
	case "network.https":
		t, ok := h.cfg.Network.Targets[q.Args[0]]
		if !ok {
			return wbapp.Fail("denied")
		}
		value, e := fetch(ctx, t, false, q.Args[1])
		if e != nil {
			return wbapp.Fail("network_failed")
		}
		return wbapp.Reply{Value: value}
	case "network.wss":
		if s.role != "user" {
			return wbapp.Fail("denied")
		}
		return h.serviceSocket(ctx, s, q)
	case "channels":
		if s.role != "user" || action != "" {
			return wbapp.Fail("denied")
		}
		return h.channel(ctx, s, ip, q)
	}
	return wbapp.Fail("unavailable")
}

func (h *Handler) Listen() error {
	c := h.cfg.Server
	srv := &http.Server{Addr: c.Listen, Handler: h, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 60 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16384}
	fmt.Println("WasBas", c.Origin)
	if c.Cert != "" {
		return srv.ListenAndServeTLS(c.Cert, c.Key)
	}
	return srv.ListenAndServe()
}
