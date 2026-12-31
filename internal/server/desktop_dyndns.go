package server

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"

	"aurago/internal/dyndns"
)

const dynRoute = "/api/desktop/dyndns"

func registerDynDNS(ctx context.Context, mux *http.ServeMux, s *Server) {
	d := &desktopDynDNS{s: s, fetch: dynRequest, wake: make(chan struct{}, 1), status: make(map[string]dynStatus)}
	mux.Handle(dynRoute, requireAdmin(s, d))
	go d.run(ctx)
}

func (d *desktopDynDNS) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	cfg := d.s.ConfigSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		jsonError(w, "desktop_disabled", 403)
		return
	}
	// Browser-only. Agent tokens cannot act on a human's mail identity.
	if r.Header.Get("Authorization") != "" || !cfg.Auth.Enabled && !systemGuardLocalBrowser(cfg, r) || r.Header.Get("Sec-Fetch-Site") == "cross-site" || r.URL.RawQuery != "" {
		jsonError(w, "forbidden", 403)
		return
	}
	if !authenticateDesktopPermission(d.s, w, r, desktopScopeAdmin) {
		return
	}
	if r.Method != "POST" && r.Method != "GET" {
		jsonError(w, "method_not_allowed", 405)
		return
	}
	// A renewed AuraGo session keeps its nonce but gets a fresh signed cookie.
	principal := "local"
	if cfg.Auth.Enabled {
		session, err := r.Cookie(sessionCookieName)
		if err != nil || !IsAuthenticated(r, cfg.Auth.SessionSecret) {
			jsonError(w, "unauthorized", 401)
			return
		}
		hash := sha256.Sum256([]byte(sessionNonce(session.Value)))
		principal = hex.EncodeToString(hash[:16])
	}
	cookie := &http.Cookie{Name: "aurago_dyn_" + principal, Path: dynRoute, HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: IsSecureRequest(r)}
	var id, phase string
	if c, err := r.Cookie(cookie.Name); err == nil {
		stage, value, _ := strings.Cut(c.Value, ".")
		if (stage == "verify" || stage == "manage") && validDynSecret(value) {
			phase, id = stage, value
		}
	}
	type result struct {
		dyndns.Reply
		Phase    string      `json:"phase"`
		Local    []dynStatus `json:"local,omitempty"`
		ReadOnly bool        `json:"readonly"`
	}
	var in dyndns.Request
	if r.Method == "POST" {
		if !sameOriginSIPBrowserRequest(r) {
			jsonError(w, "forbidden", 403)
			return
		}
		media, _, e := mime.ParseMediaType(r.Header.Get("Content-Type"))
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048))
		dec.DisallowUnknownFields()
		if e != nil || media != "application/json" || dec.Decode(&in) != nil || dec.Decode(&struct{}{}) != io.EOF {
			jsonError(w, "invalid_request", 400)
			return
		}
		in.Name = strings.ToLower(strings.TrimSpace(in.Name))
		op := desktopWrite
		switch in.Action {
		case "list":
			op = desktopRead
		case "logout":
			op = desktopStop
		case "request", "verify":
		case "check", "reserve", "configure", "stop", "delete", "forget":
			if !dyndns.ValidName(in.Name) {
				jsonError(w, "invalid_name", 400)
				return
			}
			if in.Action == "check" {
				op = desktopRead
			}
		default:
			jsonError(w, "invalid_request", 400)
			return
		}
		if !checkDesktopOperation(d.s, w, r, op) {
			return
		}
	}
	// No account, challenge cookie or local updater state participates in a check.
	if in.Action == "check" {
		out := d.api(r.Context(), dyndns.Request{Action: "check", Name: in.Name}, "")
		switch {
		case out.Error == "rate_limit":
			jsonError(w, "rate_limit", http.StatusTooManyRequests)
		case out.Error == "invalid_name":
			jsonError(w, "invalid_name", http.StatusBadRequest)
		case out.Error != "" || out.Available == nil:
			jsonError(w, "unavailable", http.StatusBadGateway)
		default:
			_ = json.NewEncoder(w).Encode(dyndns.Reply{Available: out.Available})
		}
		return
	}
	res := result{Phase: phase, ReadOnly: cfg.VirtualDesktop.ReadOnly}
	if in.Action == "logout" {
		cookie.MaxAge = -1
		http.SetCookie(w, cookie)
		if id != "" {
			d.api(r.Context(), dyndns.Request{Action: "logout"}, id)
		}
		data, _ := d.load()
		_ = json.NewEncoder(w).Encode(result{ReadOnly: cfg.VirtualDesktop.ReadOnly, Local: d.state(data)})
		return
	}
	// No overlapping key rotations can overwrite a newer Vault snapshot.
	mutates := in.Action == "configure" || in.Action == "stop" || in.Action == "delete" || in.Action == "forget"
	if mutates {
		d.change.Lock()
		defer d.change.Unlock()
	}
	data, err := d.load()
	if err != nil {
		jsonError(w, "vault", 503)
		return
	}
	if in.Action == "forget" {
		if _, ok := data[in.Name]; !ok {
			jsonError(w, "not_found", 404)
			return
		}
		delete(data, in.Name)
		if d.save(r.Context(), data) != nil {
			jsonError(w, "vault", 503)
			return
		}
	} else if in.Action != "" {
		if in.Action != "request" && (id == "" || in.Action == "verify" && phase != "verify" || in.Action != "verify" && phase != "manage") {
			jsonError(w, "expired", 403)
			return
		}
		if in.Action == "request" {
			id = ""
		}
		out := d.api(r.Context(), in, id)
		if out.Error != "" {
			if out.Error == "expired" {
				cookie.MaxAge = -1
				http.SetCookie(w, cookie)
			}
			jsonError(w, out.Error, 400)
			return
		}
		if in.Action == "request" || in.Action == "verify" {
			if !validDynSecret(out.Token) {
				jsonError(w, "unavailable", 502)
				return
			}
			res.Phase, cookie.MaxAge = "verify", 600
			if in.Action == "verify" {
				res.Phase, cookie.MaxAge = "manage", 1800
			}
			cookie.Value = res.Phase + "." + out.Token
			http.SetCookie(w, cookie)
		}
		res.Names = out.Names
		if mutates {
			if err := d.apply(r.Context(), data, in, out); err != nil {
				jsonError(w, "vault", 503)
				return
			}
			if in.Action == "configure" && in.Mode == "router" {
				res.Key = out.Key
			}
		}
	}
	res.Local = d.state(data)
	_ = json.NewEncoder(w).Encode(res)
}

func (d *desktopDynDNS) save(ctx context.Context, data map[string]dynBinding) error {
	raw, err := json.Marshal(data)
	if err != nil {
		return err
	}
	err = publishDesktopResult(ctx, func() error {
		if len(data) == 0 {
			return d.s.Vault.DeleteSecret(dynVaultKey)
		}
		return d.s.Vault.WriteSecret(dynVaultKey, string(raw))
	})
	if err != nil {
		return err
	}
	// Mutations own d.change. Cancel any snapshot that still has an old key.
	if d.cancel != nil {
		d.cancel()
	}
	d.mu.Lock()
	for name, status := range d.status {
		if data[name].KeyID != status.KeyID {
			delete(d.status, name)
		}
	}
	d.mu.Unlock()
	if len(data) != 0 {
		select {
		case d.wake <- struct{}{}:
		default:
		}
	}
	return nil
}

func (d *desktopDynDNS) apply(ctx context.Context, data map[string]dynBinding, in dyndns.Request, out dyndns.Reply) error {
	_, existing := data[in.Name]
	if in.Action == "configure" {
		if !validDynSecret(out.Key) {
			return errors.New("invalid key")
		}
		if in.Mode == "auto" {
			for _, record := range out.Names {
				if record.Name == in.Name && record.Mode == "auto" && len(record.KeyID) == 16 && record.Family == in.Family && dyndns.ValidFamily(in.Family) {
					data[in.Name] = dynBinding{Key: out.Key, KeyID: record.KeyID, Family: record.Family}
					return d.save(ctx, data)
				}
			}
			return errors.New("missing binding")
		}
	}
	if existing {
		delete(data, in.Name)
		return d.save(ctx, data)
	}
	return nil
}
