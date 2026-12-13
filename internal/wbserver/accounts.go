package wbserver

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"database/sql"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"aurago/internal/wbapp"
	"golang.org/x/crypto/argon2"
)

func openState(dir string) (*sql.DB, error) {
	if e := os.MkdirAll(dir, 0700); e != nil {
		return nil, e
	}
	r, e := wbapp.OpenDir(dir)
	if e != nil {
		return nil, e
	}
	defer r.Close()
	name := filepath.Join(dir, "accounts.sqlite")
	if strings.ContainsAny(name, "?#") {
		return nil, errors.New("invalid data path")
	}
	f, e := r.OpenFile("accounts.sqlite", os.O_CREATE|os.O_RDWR, 0600)
	if e != nil {
		return nil, e
	}
	f.Close()
	db, e := sql.Open("sqlite", name+"?_defensive=1&_pragma=trusted_schema(0)&_pragma=busy_timeout(3000)")
	if e != nil {
		return nil, e
	}
	db.SetMaxOpenConns(1)
	_, e = db.Exec(`CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY,salt BLOB NOT NULL,hash BLOB NOT NULL,storage_id TEXT UNIQUE NOT NULL);
 CREATE TABLE IF NOT EXISTS usage(day TEXT,bucket TEXT,n INTEGER,PRIMARY KEY(day,bucket));
 CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY,expires INTEGER);`)
	if e != nil {
		db.Close()
		return nil, e
	}
	return db, nil
}
func derive(password, salt []byte) []byte { return argon2.IDKey(password, salt, 3, 64*1024, 2, 32) }
func User(dir, verb, name string, password []byte) error {
	if !wbapp.ValidID(name) || name == "guest" || name == "webhook" {
		return errors.New("invalid account name")
	}
	db, e := openState(dir)
	if e != nil {
		return e
	}
	defer db.Close()
	if verb == "remove" {
		_, e = db.Exec("DELETE FROM users WHERE name=?", name)
		return e
	}
	if len(password) < 12 || len(password) > 256 {
		return errors.New("use 12 to 256 bytes for the password")
	}
	salt := make([]byte, 16)
	if _, e = rand.Read(salt); e != nil {
		return e
	}
	hash := derive(password, salt)
	switch verb {
	case "add":
		_, e = db.Exec("INSERT INTO users VALUES(?,?,?,?)", name, salt, hash, wbapp.Key())
	case "password":
		var res sql.Result
		res, e = db.Exec("UPDATE users SET salt=?,hash=? WHERE name=?", salt, hash, name)
		if e == nil {
			if n, _ := res.RowsAffected(); n != 1 {
				return errors.New("unknown account")
			}
		}
	default:
		return errors.New("unknown account command")
	}
	return e
}

type session struct {
	name, role, csrf, storageID string
	revision                    []byte
	expires                     time.Time
	mu                          sync.Mutex
	closed                      bool
	rooms                       map[string]chan string
	sockets                     map[string]*socket
}

func (s *session) close() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.closed = true
	for _, conn := range s.sockets {
		conn.conn.Close()
	}
	s.rooms = nil
	s.sockets = nil
}
func (h *Handler) identity(r *http.Request) *session {
	cookie, e := r.Cookie(h.cookieName())
	if e != nil {
		return nil
	}
	h.mu.Lock()
	sess := h.sessions[cookie.Value]
	h.mu.Unlock()
	if sess == nil || !sess.expires.After(time.Now()) {
		return nil
	}
	if sess.role == "user" {
		var salt []byte
		if h.db.QueryRowContext(r.Context(), "SELECT salt FROM users WHERE name=?", sess.name).Scan(&salt) != nil || subtle.ConstantTimeCompare(salt, sess.revision) != 1 {
			return nil
		}
	}
	return sess
}
func (h *Handler) cookieName() string {
	if h.cfg.Server.Public || h.cfg.Server.Cert != "" {
		return "__Host-wasbas"
	}
	return "wb-local"
}
func (h *Handler) checkLogin(name string, password string) ([]byte, bool) {
	if !wbapp.ValidID(name) || len(password) > 256 {
		return nil, false
	}
	select {
	case h.hashSlots <- struct{}{}:
		defer func() { <-h.hashSlots }()
	default:
		return nil, false
	}
	var salt, hash []byte
	e := h.db.QueryRow("SELECT salt,hash FROM users WHERE name=?", name).Scan(&salt, &hash)
	if e != nil {
		salt = make([]byte, 16)
	}
	valid := subtle.ConstantTimeCompare(derive([]byte(password), salt), hash) == 1
	return salt, valid && e == nil
}
func (h *Handler) login(w http.ResponseWriter, r *http.Request, ip string) {
	if !h.admit("login:"+ip, 10) {
		http.Error(w, "rate limit", 429)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	if r.ParseForm() != nil {
		http.Error(w, "invalid request", 400)
		return
	}
	s := &session{name: r.PostForm.Get("name"), role: "user", csrf: wbapp.Key(), expires: time.Now().Add(sessionTTL), rooms: map[string]chan string{}, sockets: map[string]*socket{}}
	if h.cfg.Server.Guests && r.PostForm.Get("guest") == "1" {
		s.name = "guest"
		s.role = "guest"
	} else {
		salt, ok := h.checkLogin(s.name, r.PostForm.Get("password"))
		if !ok {
			http.Error(w, "Login failed", 403)
			return
		}
		// Reusing a deleted account name must never reattach its data.
		if h.db.QueryRowContext(r.Context(), "SELECT storage_id FROM users WHERE name=? AND salt=?", s.name, salt).Scan(&s.storageID) != nil {
			http.Error(w, "Login failed", 403)
			return
		}
		s.revision = salt
	}
	h.mu.Lock()
	if old, e := r.Cookie(h.cookieName()); e == nil {
		h.removeLocked(old.Value)
	}
	if len(h.sessions) >= 1024 {
		h.mu.Unlock()
		http.Error(w, "busy", 503)
		return
	}
	key := wbapp.Key()
	h.sessions[key] = s
	h.mu.Unlock()
	http.SetCookie(w, &http.Cookie{Name: h.cookieName(), Value: key, Path: "/", HttpOnly: true, Secure: h.cookieName() == "__Host-wasbas", SameSite: http.SameSiteStrictMode, MaxAge: int(sessionTTL.Seconds())})
	http.Redirect(w, r, "/", http.StatusSeeOther)
}
func (h *Handler) removeLocked(key string) {
	if s := h.sessions[key]; s != nil {
		s.close()
		delete(h.sessions, key)
	}
}

// Reserve before calling a provider. Unknown billing outcomes stay charged.
func (h *Handler) reserve(ctx context.Context, m Model, op, user, ip, action string) bool {
	tx, e := h.db.BeginTx(ctx, nil)
	if e != nil {
		return false
	}
	defer tx.Rollback()
	day := time.Now().UTC().Format("2006-01-02")
	if _, e = tx.ExecContext(ctx, "DELETE FROM usage WHERE day<?", day); e != nil {
		return false
	}
	for k, limit := range map[string]int{"total": m.Total, "user:" + user: m.PerUser, "ip:" + ip: m.PerIP, "action:" + action: m.PerAction} {
		result, err := tx.ExecContext(ctx, `INSERT INTO usage VALUES(?,?,1) ON CONFLICT(day,bucket) DO UPDATE SET n=n+1 WHERE n<?`, day, wbapp.Digest([]byte(op+":"+k)), limit)
		if err != nil || limit < 1 {
			return false
		}
		n, err := result.RowsAffected()
		if err != nil || n != 1 {
			return false
		}
	}
	return tx.Commit() == nil
}
