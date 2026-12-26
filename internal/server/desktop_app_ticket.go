package server

import (
	"bytes"
	"context"
	"encoding/hex"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"aurago/internal/desktop"

	"golang.org/x/net/html"
)

// A sandboxed app iframe has an opaque origin, so its styles, images and fonts
// arrive without the session cookie. The ticket in their path stands in for it,
// but only for the files of that app's published manifest, only for five minutes
// and only while the session that asked for the ticket lives. While the login is
// off the ticket replaces no cookie and only earns those files the CORS header.

// desktopAppFiles tells the page handler which files the frame can load through its ticket.
type desktopAppFiles struct {
	published func(path string) bool // nil without a usable ticket
	only      bool                   // no cookie: nothing else may be inlined
}

type desktopAppFilesKey struct{}

// While the login is off there is no session to bind a ticket to and maybe no
// session secret. Such a ticket only proves that AuraGo's own page asked for the
// frame, which the CORS header depends on. Its own key makes it worthless as soon
// as the login is on.
var desktopOpenTicketSecret = sync.OnceValue(func() string {
	secret, err := GenerateRandomHex(32)
	if err != nil {
		return ""
	}
	return secret
})

// issueDesktopOpenTicket issues a login-off ticket for a published app page.
// An empty result makes the caller use the plain address.
func (s *Server) issueDesktopOpenTicket(ctx context.Context, svc *desktop.Service, path string, now time.Time) string {
	appID, page, ok := splitDesktopAppPath(path)
	if !ok {
		return ""
	}
	covered, err := svc.GeneratedAppCoversFiles(ctx, appID, page)
	if err != nil {
		s.Logger.Warn("desktop app ticket manifest check failed", "app_id", appID, "error", err)
		return ""
	}
	if !covered {
		return ""
	}
	token, err := issueDesktopEmbedToken(desktopOpenTicketSecret(), path, now)
	if err != nil {
		s.Logger.Warn("desktop app ticket could not be issued", "app_id", appID, "error", err)
		return ""
	}
	return token
}

// issueDesktopSessionTicket binds an embed ticket to the requesting session.
func issueDesktopSessionTicket(secret, rawPath, sessionValue string, now time.Time) (string, time.Time, error) {
	normalized, err := normalizeDesktopEmbedPath(rawPath)
	if err != nil {
		return "", time.Time{}, err
	}
	expires := sessionExpiry(secret, sessionValue)
	if expires.IsZero() {
		return "", time.Time{}, fmt.Errorf("desktop ticket requires a valid session")
	}
	if limit := now.Add(desktopEmbedTokenTTL); limit.Before(expires) {
		expires = limit
	}
	key := sessionRevocationKey(secret, sessionValue)
	token, err := signDesktopEmbedPayload(secret, desktopEmbedTokenPayload{
		Path:    normalized,
		Expires: expires.Unix(),
		Session: hex.EncodeToString(key[:]),
	})
	if err != nil {
		return "", time.Time{}, err
	}
	return token, time.Unix(expires.Unix(), 0).UTC(), nil
}

// issueDesktopRequestTicket issues a session ticket to a browser session. Other
// clients keep the sessionless ticket, which authorizes no app files by itself.
func issueDesktopRequestTicket(r *http.Request, secret, path string, now time.Time) (string, time.Time, error) {
	if IsAuthenticated(r, secret) {
		if cookie, err := r.Cookie(sessionCookieName); err == nil {
			return issueDesktopSessionTicket(secret, path, cookie.Value, now)
		}
	}
	token, err := issueDesktopEmbedToken(secret, path, now)
	return token, now.Add(desktopEmbedTokenTTL), err
}

// desktopAppTicketTarget returns the app, the ticket's page and the requested
// file (both relative to the app folder) of a live ticket request.
func desktopAppTicketTarget(r *http.Request, secret string, now time.Time, sessionRequired bool) (appID, page, file string, ok bool) {
	if r == nil || (r.Method != http.MethodGet && r.Method != http.MethodHead) {
		return "", "", "", false
	}
	payload, valid := parseDesktopEmbedToken(desktopTicketFromRequest(r), secret, now)
	if !valid || sessionRequired && !desktopTicketSessionLive(payload.Session, now) {
		return "", "", "", false
	}
	requested, err := normalizeDesktopEmbedPath(strings.TrimPrefix(r.URL.Path, "/files/desktop/"))
	// The file server uses the literal path, while normalizing unescapes a second
	// time and trims. Only identical spellings keep "checked" and "served" equal.
	if err != nil || r.URL.Path != "/files/desktop/"+requested {
		return "", "", "", false
	}
	appID, page, ok = splitDesktopAppPath(payload.Path)
	requestedID, file, requestOK := splitDesktopAppPath(requested)
	if !ok || !requestOK || requestedID != appID {
		return "", "", "", false
	}
	return appID, page, file, true
}

func splitDesktopAppPath(path string) (appID, file string, ok bool) {
	rest, ok := strings.CutPrefix(path, "Apps/")
	if !ok {
		return "", "", false
	}
	appID, file, ok = strings.Cut(rest, "/")
	return appID, file, ok && appID != "" && file != ""
}

func desktopTicketSessionLive(sid string, now time.Time) bool {
	raw, err := hex.DecodeString(sid)
	var key [32]byte
	if err != nil || len(raw) != len(key) {
		return false
	}
	copy(key[:], raw)
	revokedSessions.Lock()
	defer revokedSessions.Unlock()
	until, revoked := revokedSessions.entries[key]
	return !revoked || !now.Before(until)
}

// validDesktopAppTicketRequest lets a session ticket reach the file handler for
// any file of its app folder. The handler decides against the manifest.
func validDesktopAppTicketRequest(r *http.Request, secret string, now time.Time) bool {
	_, _, _, ok := desktopAppTicketTarget(r, secret, now, true)
	return ok
}

// desktopAppTicketAccess reports whether the ticket alone authorizes this file.
// It returns the request the handler has to continue with. Any doubt means no,
// and the caller then applies the normal desktop permission check.
func (s *Server) desktopAppTicketAccess(w http.ResponseWriter, r *http.Request) (*http.Request, bool) {
	s.CfgMu.RLock()
	enabled, secret := s.Cfg.Auth.Enabled, s.Cfg.Auth.SessionSecret
	s.CfgMu.RUnlock()
	if !enabled {
		secret = desktopOpenTicketSecret()
	}
	appID, page, file, ok := desktopAppTicketTarget(r, secret, time.Now(), enabled)
	if !enabled {
		// A page served without a login must not mint camera tickets with the session secret.
		r = r.WithContext(context.WithValue(r.Context(), desktopTicketContextKey{}, ""))
	}
	if !ok {
		return r, false
	}
	svc, _, err := s.getDesktopService(r.Context())
	if err != nil {
		s.Logger.Warn("desktop service unavailable for app ticket", "error", err)
		return r, false
	}
	covered, err := svc.GeneratedAppCoversFiles(r.Context(), appID, page, file)
	if err != nil {
		s.Logger.Warn("desktop app ticket manifest check failed", "app_id", appID, "error", err)
		return r, false
	}
	if !covered {
		return r, false
	}
	// Module scripts, fonts, fetch and wasm are CORS requests from an opaque origin.
	w.Header().Set("Access-Control-Allow-Origin", "*")
	ctx := r.Context()
	only := enabled && !IsAuthenticated(r, secret)
	if only {
		// Without the cookie, the served page must neither mint further tickets (they
		// would outlive this one) nor inline files the manifest does not cover.
		ctx = context.WithValue(ctx, desktopTicketContextKey{}, "")
	}
	published := func(path string) bool {
		id, sibling, ok := splitDesktopAppPath(path)
		if !ok || id != appID {
			return false
		}
		covered, err := svc.GeneratedAppCoversFiles(ctx, appID, sibling)
		return err == nil && covered
	}
	return r.WithContext(context.WithValue(ctx, desktopAppFilesKey{}, desktopAppFiles{published: published, only: only})), true
}

func desktopAppFilesFrom(r *http.Request) desktopAppFiles {
	files, _ := r.Context().Value(desktopAppFilesKey{}).(desktopAppFiles)
	return files
}

// desktopScriptLoading reads the attributes of a script tag. Module scripts import
// relative to their file, and defer, async and nomodule have no effect on inline
// scripts, so such tags have to stay external wherever the frame can load the file.
func desktopScriptLoading(tag []byte) (module, external bool) {
	z := html.NewTokenizer(bytes.NewReader(tag))
	if tt := z.Next(); tt != html.StartTagToken && tt != html.SelfClosingTagToken {
		return false, false
	}
	_, more := z.TagName()
	typed := false
	for more {
		var key, value []byte
		key, value, more = z.TagAttr()
		switch string(key) {
		case "type":
			// Like a browser, only the first of repeated attributes counts.
			if !typed {
				typed, module = true, strings.EqualFold(strings.TrimSpace(string(value)), "module")
			}
		case "defer", "async", "nomodule":
			external = true
		}
	}
	return module, external || module
}
