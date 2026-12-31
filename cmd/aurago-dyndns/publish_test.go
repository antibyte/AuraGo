package main

import (
	"context"
	"errors"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"aurago/internal/dyndns"
)

func TestWithdrawMustBeAcknowledged(t *testing.T) {
	s := testRegistry(t, ":memory:")
	a := signIn(t, s, "a@example.org")
	b := signIn(t, s, "b@example.org")
	const reserve = `{"action":"reserve","name":"desk"}`
	check := func(want bool) {
		t.Helper()
		out := api(t, s, "", `{"action":"check","name":"desk"}`)
		if out.Available == nil || *out.Available != want {
			t.Fatalf("wrong availability during withdrawal, want %t", want)
		}
	}
	api(t, s, a, reserve)
	k := api(t, s, a, `{"action":"configure","name":"desk","mode":"auto","family":"ipv4"}`).Key
	if nic(s, "desk", k, "8.8.8.8", "") != "good 8.8.8.8" {
		t.Fatal("not active")
	}
	if api(t, s, a, `{"action":"delete","name":"desk","confirm":"desk"}`).Error != "" {
		t.Fatal("withdraw failed")
	}
	if nic(s, "desk", k, "8.8.8.8", "") != "badauth" {
		t.Fatal("key remained active")
	}
	now := time.Now()
	s.publish = func(context.Context, string, string, string) error { return errors.New("DNS unavailable") }
	if s.flush(t.Context(), now) == nil {
		t.Fatal("failed publication ignored")
	}
	if err := s.sweep(t.Context(), now.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if api(t, s, b, reserve).Error != "taken" {
		t.Fatal("released before acknowledgement")
	}
	check(false)
	s.publish = func(_ context.Context, name, v4, v6 string) error {
		if name != "desk" || v4 != "" || v6 != "" {
			t.Fatal("wrong DNS state")
		}
		return nil
	}
	if err := s.flush(t.Context(), now.Add(30*time.Second)); err != nil {
		t.Fatal(err)
	}
	if err := s.sweep(t.Context(), now.Add(59*time.Second)); err != nil {
		t.Fatal(err)
	}
	if api(t, s, b, reserve).Error != "taken" {
		t.Fatal("released before TTL")
	}
	check(false)
	if err := s.sweep(t.Context(), now.Add(2*time.Minute)); err != nil {
		t.Fatal(err)
	}
	check(true)
	if api(t, s, b, reserve).Error != "" {
		t.Fatal("not released")
	}
}

func TestDNSRevisionAndExpiry(t *testing.T) {
	for _, c := range []struct{ start, want string }{
		{"2026-10-31", "2027-02-28"}, {"2027-10-31", "2028-02-29"}, {"2026-09-10", "2027-01-10"},
	} {
		start, _ := time.Parse(time.DateOnly, c.start)
		if time.Unix(expiry(start), 0).UTC().Format(time.DateOnly) != c.want {
			t.Fatal("wrong expiry", c)
		}
	}
	s := testRegistry(t, ":memory:")
	id := signIn(t, s, "owner@example.org")
	api(t, s, id, `{"action":"reserve","name":"desk"}`)
	key := api(t, s, id, `{"action":"configure","name":"desk","mode":"auto","family":"both"}`).Key
	var published []string
	s.publish = func(_ context.Context, name, v4, v6 string) error {
		published = append(published, v4)
		if len(published) == 1 && nic(s, name, key, "8.8.8.8", "") != "good 8.8.8.8" {
			t.Fatal("concurrent update failed")
		}
		return nil
	}
	now := time.Now().Add(time.Second)
	if err := s.flush(t.Context(), now); err != nil || len(published) != 2 || published[1] != "8.8.8.8" {
		t.Fatal("lost update", err, published)
	}
	if err := s.sweep(t.Context(), now.AddDate(0, 5, 0)); err != nil {
		t.Fatal(err)
	}
	if nic(s, "desk", key, "8.8.8.8", "") != "badauth" {
		t.Fatal("expired key")
	}
	if err := s.flush(t.Context(), now.AddDate(0, 5, 0)); err != nil || len(published) != 3 || published[2] != "" {
		t.Fatal("expiry left records", err)
	}
}

func TestRejectUntrustedRequests(t *testing.T) {
	s := testRegistry(t, ":memory:")
	for _, bad := range []string{"unknown", "origin", "missing_ip", "query", "trailing", "too_long", "bad_content"} {
		body := `{"action":"request","email":"a@example.org"}`
		if bad == "unknown" {
			body = `{"action":"verify","unchecked":true}`
		}
		if bad == "trailing" {
			body += "{}"
		}
		if bad == "too_long" {
			body += strings.Repeat(" ", 3000)
		}
		url := "/api"
		if bad == "query" {
			url += "?code=123"
		}
		req := httptest.NewRequest("POST", url, strings.NewReader(body))
		if bad != "missing_ip" {
			req.Header.Set("X-Real-IP", "8.8.8.8")
		}
		if bad != "bad_content" {
			req.Header.Set("Content-Type", "application/json")
		}
		if bad == "origin" {
			req.Header.Set("Origin", "https://example.org")
		}
		w := httptest.NewRecorder()
		s.ServeHTTP(w, req)
		if w.Code < 400 || w.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatal("accepted", bad)
		}
	}
	for _, name := range []string{"@", "bad.inject", "x\nserver example", "-first", "x--y", "v4", "v6", "mail", "aa", "aaa-", "xn--p1ai", "dyn.aurago.org", "*"} {
		if dyndns.ValidName(name) || dnsPublisher("unused")(t.Context(), name, "", "") == nil {
			t.Fatal("accepted name", name)
		}
	}
}
