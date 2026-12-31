package main

import (
	"encoding/json"
	"io"
	"mime"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"time"

	"aurago/internal/dyndns"
)

// In addition to ordinary LAN addresses exclude shared, documentation,
// transition and benchmarking networks, and the service's own infrastructure.
var excluded = func() []netip.Prefix {
	var out []netip.Prefix
	for _, p := range []string{
		"0.0.0.0/8", "100.64.0.0/10", "192.0.0.0/24", "192.0.2.0/24", "192.88.99.0/24",
		"198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "240.0.0.0/4",
		"2001::/23", "2001:db8::/32", "2002::/16", "3fff::/20",
		"194.13.80.197/32", "23.94.63.151/32", "2a03:4000:43:1d1::/64",
	} {
		out = append(out, netip.MustParsePrefix(p))
	}
	return out
}()

func publicIP(ip netip.Addr) bool {
	if !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.Zone() != "" || ip.Is6() && ip.As16()[0]>>5 != 1 {
		return false
	}
	for _, p := range excluded {
		if p.Contains(ip) {
			return false
		}
	}
	return true
}

func (s *registry) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// The only listener is a private Unix socket. nginx replaces this header.
	ip, err := netip.ParseAddr(r.Header.Get("X-Real-IP"))
	if err != nil || r.Header.Get("Origin") != "" || r.Header.Get("Sec-Fetch-Site") != "" {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}
	ip = ip.Unmap()
	switch r.URL.Path {
	case "/api":
		media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if r.Method != "POST" || r.URL.RawQuery != "" || err != nil || media != "application/json" {
			http.Error(w, "bad request", 400)
			return
		}
		var in dyndns.Request
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048))
		dec.DisallowUnknownFields()
		if dec.Decode(&in) != nil || dec.Decode(&struct{}{}) != io.EOF {
			http.Error(w, "bad request", 400)
			return
		}
		now := time.Now()
		ctx := r.Context()
		var out dyndns.Reply
		id, bearer := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !bearer {
			id = ""
		}
		switch in.Action {
		case "check":
			name := strings.ToLower(strings.TrimSpace(in.Name))
			switch {
			case !s.auth.allowCheck(now, ip):
				out.Error = "rate_limit"
			case !dyndns.ValidName(name):
				out.Error = "invalid_name"
			default:
				// Even unpublished reservations and withdrawals awaiting DNS expiry occupy a label.
				var free bool
				err = s.db.QueryRowContext(ctx, "SELECT NOT EXISTS(SELECT 1 FROM hosts WHERE name=?)", name).Scan(&free)
				out.Available = &free
			}
		case "request":
			out.Token, out.Error = s.auth.start(ctx, now, ip, in.Email, in.Language)
		case "verify":
			out.Token, out.Error = s.auth.verify(now, id, in.Code)
			if out.Error == "" {
				err = s.list(ctx, s.auth.owner(now, out.Token, false), now, &out)
			}
		case "logout":
			s.auth.owner(now, id, true)
		default:
			err = s.manage(ctx, now, s.auth.owner(now, id, false), in, &out)
		}
		if err != nil {
			out = dyndns.Reply{Error: "unavailable"}
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(out)
	case "/nic/update":
		s.nic(w, r, ip)
	default:
		http.NotFound(w, r)
	}
}

func (s *registry) nic(w http.ResponseWriter, r *http.Request, ip netip.Addr) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	if r.Method != "GET" && r.Method != "POST" || r.ContentLength != 0 {
		http.Error(w, "badagent", 400)
		return
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || len(r.URL.RawQuery) > 384 {
		http.Error(w, "badagent", 400)
		return
	}
	for name, values := range q {
		if (name != "hostname" && name != "myip") || len(values) != 1 {
			http.Error(w, "badagent", 400)
			return
		}
	}
	user, key, ok := r.BasicAuth()
	name := strings.TrimSuffix(strings.ToLower(user), "."+dyndns.Zone)
	if !ok || !dyndns.ValidName(name) || len(key) != 43 {
		w.Header().Set("WWW-Authenticate", `Basic realm="AuraGo DynDNS"`)
		http.Error(w, "badauth", 401)
		return
	}
	if host := strings.ToLower(q.Get("hostname")); q.Has("hostname") && host != name+"."+dyndns.Zone && host != name {
		http.Error(w, "nohost", 400)
		return
	}
	if !publicIP(ip) || q.Get("myip") != "" && q.Get("myip") != ip.String() {
		http.Error(w, "badip", 400)
		return
	}
	answer := s.update(r.Context(), time.Now(), name, key, ip)
	switch answer {
	case "badauth":
		w.Header().Set("WWW-Authenticate", `Basic realm="AuraGo DynDNS"`)
		w.WriteHeader(401)
	case "badip":
		w.WriteHeader(400)
	case "911":
		w.WriteHeader(503)
	}
	_, _ = io.WriteString(w, answer+"\n")
}
