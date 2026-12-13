package wbserver

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"aurago/internal/wbapp"
	"github.com/gorilla/websocket"
)

func (h *Handler) hook(w http.ResponseWriter, r *http.Request, ip string) {
	name := strings.TrimPrefix(r.URL.Path, "/hooks/")
	env := h.cfg.Services.Secrets[name]
	ts := r.Header.Get("X-WasBas-Time")
	stamp, e := strconv.ParseInt(ts, 10, 64)
	now := time.Now().Unix()
	if !h.cfg.Services.Webhooks || env == "" || e != nil || stamp < now-300 || stamp > now+300 || len(os.Getenv(env)) < 32 {
		w.WriteHeader(403)
		return
	}
	raw, e := io.ReadAll(http.MaxBytesReader(w, r.Body, 65536))
	if e != nil {
		w.WriteHeader(413)
		return
	}
	mac := hmac.New(sha256.New, []byte(os.Getenv(env)))
	io.WriteString(mac, name+"."+ts+".")
	mac.Write(raw)
	sig, e := hex.DecodeString(r.Header.Get("X-WasBas-Signature"))
	if e != nil || !hmac.Equal(mac.Sum(nil), sig) {
		w.WriteHeader(403)
		return
	}
	ctx := r.Context()
	if _, e = h.db.ExecContext(ctx, "DELETE FROM receipts WHERE expires<?", now); e != nil {
		w.WriteHeader(503)
		return
	}
	if _, e = h.db.ExecContext(ctx, "INSERT INTO receipts VALUES(?,?)", wbapp.Digest(sig), stamp+300); e != nil {
		w.WriteHeader(409)
		return
	}
	send(w, h.action(ctx, &session{name: "webhook", role: "webhook"}, ip, name, string(raw), true))
}

func (h *Handler) broadcast(room, msg string) wbapp.Reply {
	if h.cfg.Services.Rooms[room] == "" || len(msg) > 16384 {
		return wbapp.Fail("invalid_message")
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	count := 0
	for _, s := range h.sessions {
		if !s.expires.After(time.Now()) || s.role != "user" {
			continue
		}
		s.mu.Lock()
		select {
		case s.rooms[room] <- msg:
			count++
		default:
		}
		s.mu.Unlock()
	}
	return wbapp.JSON(count)
}
func readMessage(ctx context.Context, in chan string) wbapp.Reply {
	select {
	case value, ok := <-in:
		if !ok {
			return wbapp.Fail("closed")
		}
		return wbapp.Reply{Value: value}
	case <-ctx.Done():
		return wbapp.Fail("cancelled")
	case <-time.After(750 * time.Millisecond):
		return wbapp.Reply{}
	}
}
func (h *Handler) channel(ctx context.Context, s *session, ip string, q wbapp.Request) wbapp.Reply {
	room := q.Args[0]
	action := h.cfg.Services.Rooms[room]
	if action == "" {
		return wbapp.Fail("denied")
	}
	s.mu.Lock()
	ch := s.rooms[room]
	if q.Op == "channel_open" && ch == nil && !s.closed && len(s.rooms) < 4 {
		ch = make(chan string, 16)
		s.rooms[room] = ch
	}
	if q.Op == "channel_close" {
		delete(s.rooms, room)
	}
	s.mu.Unlock()
	if ch == nil {
		return wbapp.Fail("closed")
	}
	switch q.Op {
	case "channel_receive":
		return readMessage(ctx, ch)
	case "channel_send":
		if len(q.Args[1]) > 16384 {
			return wbapp.Fail("too_large")
		}
		return h.action(ctx, s, ip, action, q.Args[1], true)
	}
	return wbapp.JSON(true)
}

type socket struct {
	conn  *websocket.Conn
	queue chan string
	write sync.Mutex
}

func (c *socket) send(msg string) bool {
	if len(msg) > 16384 {
		return false
	}
	c.write.Lock()
	defer c.write.Unlock()
	c.conn.SetWriteDeadline(time.Now().Add(4 * time.Second))
	return c.conn.WriteMessage(websocket.TextMessage, []byte(msg)) == nil
}

func (h *Handler) upgrade(w http.ResponseWriter, r *http.Request, s *session, ip string) {
	room := strings.TrimPrefix(r.URL.Path, "/rooms/")
	if !h.cfg.Services.Websockets || s.role != "user" || h.cfg.Services.Rooms[room] == "" || r.Header.Get("Origin") != h.cfg.Server.Origin {
		w.WriteHeader(403)
		return
	}
	select {
	case h.socketSlots <- struct{}{}:
	default:
		w.WriteHeader(503)
		return
	}
	up := websocket.Upgrader{HandshakeTimeout: 4 * time.Second, CheckOrigin: func(req *http.Request) bool { return req.Header.Get("Origin") == h.cfg.Server.Origin }}
	conn, e := up.Upgrade(w, r, nil)
	if e != nil {
		<-h.socketSlots
		return
	}
	ch := make(chan string, 16)
	s.mu.Lock()
	if s.closed || s.rooms[room] != nil || len(s.rooms) >= 4 {
		s.mu.Unlock()
		conn.Close()
		<-h.socketSlots
		return
	}
	s.rooms[room] = ch
	s.mu.Unlock()
	// After hijacking, release the HTTP slot. Never use the response writer again.
	ctx, cancel := context.WithDeadline(context.Background(), s.expires)
	r = r.Clone(ctx)
	go func() {
		defer func() {
			cancel()
			conn.Close()
			<-h.socketSlots
			s.mu.Lock()
			if s.rooms[room] == ch {
				delete(s.rooms, room)
			}
			s.mu.Unlock()
		}()
		conn.SetReadLimit(16384)
		conn.SetReadDeadline(time.Now().Add(45 * time.Second))
		conn.SetPongHandler(func(string) error { return conn.SetReadDeadline(time.Now().Add(45 * time.Second)) })
		for {
			kind, b, e := conn.ReadMessage()
			if e != nil || kind != websocket.TextMessage || !utf8.Valid(b) || h.identity(r) != s || !h.admit("room:"+s.csrf, 120) {
				return
			}
			if result := h.action(ctx, s, ip, h.cfg.Services.Rooms[room], string(b), true); result.Error != "" {
				return
			}
		}
	}()
	go func() {
		defer cancel()
		defer conn.Close()
		ticker := time.NewTicker(20 * time.Second)
		defer ticker.Stop()
		c := socket{conn: conn}
		for {
			select {
			case <-ctx.Done():
				return
			case msg := <-ch:
				if h.identity(r) != s || !c.send(msg) {
					return
				}
			case <-ticker.C:
				if h.identity(r) != s || conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(3*time.Second)) != nil {
					return
				}
			}
		}
	}()
}
func (h *Handler) serviceSocket(ctx context.Context, s *session, q wbapp.Request) wbapp.Reply {
	name := q.Args[0]
	target, ok := h.cfg.Network.Targets[name]
	if !ok || !strings.HasPrefix(target.URL, "wss://") {
		return wbapp.Fail("denied")
	}
	s.mu.Lock()
	c := s.sockets[name]
	s.mu.Unlock()
	if q.Op == "service_socket_open" && c == nil {
		select {
		case h.socketSlots <- struct{}{}:
		default:
			return wbapp.Fail("busy")
		}
		conn, e := connect(ctx, target)
		if e != nil {
			<-h.socketSlots
			return wbapp.Fail("network_failed")
		}
		s.mu.Lock()
		if s.closed || len(s.sockets) >= 4 || s.sockets[name] != nil {
			s.mu.Unlock()
			conn.Close()
			<-h.socketSlots
			return wbapp.Fail("busy")
		}
		c = &socket{conn: conn, queue: make(chan string, 16)}
		s.sockets[name] = c
		s.mu.Unlock()
		go func() {
			defer func() {
				conn.Close()
				close(c.queue)
				<-h.socketSlots
				s.mu.Lock()
				if s.sockets[name] == c {
					delete(s.sockets, name)
				}
				s.mu.Unlock()
			}()
			conn.SetReadLimit(16384)
			conn.SetReadDeadline(s.expires)
			for {
				kind, b, e := conn.ReadMessage()
				if e != nil || kind != websocket.TextMessage || !utf8.Valid(b) || target.Secret != "" && strings.Contains(string(b), os.Getenv(target.Secret)) {
					return
				}
				select {
				case c.queue <- string(b):
				default:
					return
				}
			}
		}()
	}
	if c == nil {
		return wbapp.Fail("closed")
	}
	switch q.Op {
	case "service_socket_send":
		if !c.send(q.Args[1]) {
			return wbapp.Fail("network_failed")
		}
	case "service_socket_receive":
		return readMessage(ctx, c.queue)
	case "service_socket_close":
		c.conn.Close()
	}
	return wbapp.JSON(true)
}
