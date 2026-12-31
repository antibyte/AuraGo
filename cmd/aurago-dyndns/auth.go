package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"math/big"
	"net/mail"
	"net/netip"
	"regexp"
	"strings"
	"sync"
	"time"
)

// Only keyed identifiers survive the request. A mail code alone is not a session.
type login struct {
	owner, proof string
	expires      time.Time
	attempts     int
}

type mailAttempt struct {
	owner   string
	network netip.Prefix
	at      time.Time
}

type nameCheck struct {
	client netip.Addr
	at     time.Time
}

type auth struct {
	secret   []byte
	send     func(context.Context, string, string, string) error
	mu       sync.Mutex
	sessions map[string]login
	sent     []mailAttempt
	checks   []nameCheck
}

// Keep public lookups separate from the email budget. IPv6 privacy addresses
// on the same connection share a limit.
func (a *auth) allowCheck(now time.Time, ip netip.Addr) bool {
	if ip.Is6() {
		ip = netip.PrefixFrom(ip, 64).Masked().Addr()
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	recent := a.checks[:0]
	count := 0
	for _, check := range a.checks {
		if now.Sub(check.at) < time.Minute {
			recent = append(recent, check)
			if check.client == ip {
				count++
			}
		}
	}
	a.checks = recent
	if count >= 12 || len(recent) >= 4096 {
		return false
	}
	a.checks = append(a.checks, nameCheck{ip, now})
	return true
}

func token() string {
	var b [32]byte
	rand.Read(b[:])
	return base64.RawURLEncoding.EncodeToString(b[:])
}

func (a *auth) digest(scope, value string) string {
	h := hmac.New(sha256.New, a.secret)
	h.Write([]byte(scope + "\x00" + value))
	return base64.RawURLEncoding.EncodeToString(h.Sum(nil))
}

var emailSyntax = regexp.MustCompile(`^[a-z0-9!#$%&'*+/=?^_{|}~-][a-z0-9.!#$%&'*+/=?^_{|}~-]{0,63}@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$`)

func (a *auth) start(ctx context.Context, now time.Time, ip netip.Addr, email, lang string) (string, string) {
	email = strings.ToLower(strings.TrimSpace(email))
	if len(email) > 254 || !emailSyntax.MatchString(email) {
		return "", "invalid_email"
	}
	if m, err := mail.ParseAddress(email); err != nil || m.Address != email {
		return "", "invalid_email"
	}
	owner := a.digest("owner", email)
	bits := 56
	if ip.Is4() {
		bits = 24
	}
	network := netip.PrefixFrom(ip, bits).Masked()
	a.mu.Lock()
	byOwner, byNetwork := 0, 0
	recent := a.sent[:0]
	var cooldown bool
	for _, req := range a.sent {
		age := now.Sub(req.at)
		if age >= 24*time.Hour {
			continue
		}
		recent = append(recent, req)
		if age >= time.Hour {
			continue
		}
		if req.owner == owner {
			byOwner++
			if age < time.Minute {
				cooldown = true
			}
		}
		if req.network == network {
			byNetwork++
		}
	}
	a.sent = recent
	if cooldown || byOwner >= 4 || byNetwork >= 8 || len(recent) >= 120 {
		a.mu.Unlock()
		return "", "rate_limit"
	}
	a.sent = append(a.sent, mailAttempt{owner, network, now})
	a.mu.Unlock()
	n, err := rand.Int(rand.Reader, big.NewInt(100000000))
	if err != nil {
		return "", "unavailable"
	}
	pin := fmt.Sprintf("%08d", n)
	pending := token()
	if err := a.send(ctx, email, pin, lang); err != nil {
		return "", "mail_failed"
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.sessions == nil {
		a.sessions = make(map[string]login)
	}
	for k, s := range a.sessions {
		if !now.Before(s.expires) {
			delete(a.sessions, k)
		}
	}
	a.sessions[pending] = login{owner: owner, proof: a.digest(pending, pin), expires: now.Add(10 * time.Minute)}
	return pending, ""
}

func (a *auth) verify(now time.Time, pending, pin string) (string, string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	s, ok := a.sessions[pending]
	if !ok || s.proof == "" || !now.Before(s.expires) {
		return "", "expired"
	}
	delete(a.sessions, pending)
	if !hmac.Equal([]byte(s.proof), []byte(a.digest(pending, pin))) {
		s.attempts++
		if s.attempts >= 5 {
			return "", "expired"
		}
		a.sessions[pending] = s
		return "", "wrong_code"
	}
	next := token()
	a.sessions[next] = login{owner: s.owner, expires: now.Add(30 * time.Minute)}
	return next, ""
}

func (a *auth) owner(now time.Time, id string, logout bool) string {
	a.mu.Lock()
	defer a.mu.Unlock()
	s, ok := a.sessions[id]
	if logout || !now.Before(s.expires) {
		delete(a.sessions, id)
		return ""
	}
	if !ok || s.proof != "" {
		return ""
	}
	return s.owner
}
