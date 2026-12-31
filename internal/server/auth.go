package server

import (
	"aurago/internal/config"
	"aurago/internal/security"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/base32"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"net"
	"net/http"
	"net/url"
	pathpkg "path"
	"regexp"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/bcrypt"
)

// ── TOTP (RFC 6238 / RFC 4226) ──────────────────────────────────────────────

// GenerateTOTPSecret generates a new random, base32-encoded TOTP secret (160-bit).
func GenerateTOTPSecret() (string, error) {
	secret := make([]byte, 20)
	if _, err := rand.Read(secret); err != nil {
		return "", err
	}
	return base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(secret), nil
}

// totpCode computes the 6-digit HOTP code for the given secret and counter.
func totpCode(secret string, counter uint64) (string, error) {
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(strings.ToUpper(secret))
	if err != nil {
		return "", fmt.Errorf("invalid TOTP secret: %w", err)
	}

	msg := make([]byte, 8)
	binary.BigEndian.PutUint64(msg, counter)

	mac := hmac.New(sha1.New, key)
	mac.Write(msg)
	h := mac.Sum(nil)

	offset := h[len(h)-1] & 0x0f
	code := (uint32(h[offset])&0x7f)<<24 |
		uint32(h[offset+1])<<16 |
		uint32(h[offset+2])<<8 |
		uint32(h[offset+3])
	code = code % 1_000_000
	return fmt.Sprintf("%06d", code), nil
}

// VerifyTOTP checks code against the current and ±1 TOTP windows (90-second grace).
func VerifyTOTP(secret, code string) bool {
	code = strings.TrimSpace(code)
	if len(code) != 6 {
		return false
	}
	now := time.Now()
	for _, delta := range []int{-1, 0, 1} {
		t := now.Add(time.Duration(delta) * 30 * time.Second)
		counter := uint64(math.Floor(float64(t.Unix()) / 30))
		expected, err := totpCode(secret, counter)
		if err != nil {
			return false
		}
		// Constant-time compare
		if hmac.Equal([]byte(expected), []byte(code)) {
			return true
		}
	}
	return false
}

// TOTPAuthURI returns the otpauth:// URI suitable for QR code generation.
func TOTPAuthURI(secret, issuer, account string) string {
	return fmt.Sprintf(
		"otpauth://totp/%s:%s?secret=%s&issuer=%s&algorithm=SHA1&digits=6&period=30",
		issuer, account, secret, issuer,
	)
}

// ── Password Hashing (bcrypt, cost 12) ──────────────────────────────────────

const bcryptCost = 12

// HashPassword returns a bcrypt hash of the plaintext password.
func HashPassword(password string) (string, error) {
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcryptCost)
	if err != nil {
		return "", err
	}
	return string(hash), nil
}

// CheckPassword verifies plaintext against a bcrypt hash.
func CheckPassword(password, hash string) bool {
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) == nil
}

// ── Session Cookies (HMAC-SHA256, stateless) ────────────────────────────────

const sessionCookieName = "aurago_session"
const desktopEmbedTokenParam = "desktop_token"
const desktopEmbedTokenTTL = 5 * time.Minute

type desktopEmbedTokenPayload struct {
	Path    string `json:"path"`
	Expires int64  `json:"exp"`
	// Session is the revocation key of the requesting browser session, never its value.
	Session string `json:"sid,omitempty"`
}

// createSessionValue produces a tamper-proof session token.
// Format: base64url(payload) + "." + hmac_hex
// Payload: "user|<unix_expires>|<session_nonce>"
func createSessionValue(secret string, expiry time.Time) string {
	nonce := make([]byte, 16)
	if _, err := rand.Read(nonce); err != nil {
		return ""
	}
	return signSessionValue(secret, expiry, hex.EncodeToString(nonce))
}

func signSessionValue(secret string, expiry time.Time, nonce string) string {
	payload := fmt.Sprintf("user|%d|%s", expiry.Unix(), nonce)
	payloadEnc := base64.URLEncoding.EncodeToString([]byte(payload))
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(payloadEnc))
	sig := hex.EncodeToString(mac.Sum(nil))
	return payloadEnc + "." + sig
}

// sessionNonce is a stable identity, not authentication; callers validate the signed token first.
func sessionNonce(value string) string {
	payload, err := base64.URLEncoding.DecodeString(strings.SplitN(value, ".", 2)[0])
	if err == nil {
		fields := strings.Split(string(payload), "|")
		if len(fields) == 3 {
			if nonce, err := hex.DecodeString(fields[2]); err == nil && len(nonce) == 16 {
				return hex.EncodeToString(nonce)
			}
		}
	}
	// Legacy signed cookies acquire the same identity when first renewed.
	digest := sha256.Sum256([]byte(value))
	return hex.EncodeToString(digest[:16])
}

// validateSessionValue verifies the signature and expiry of a session token.
func validateSessionValue(secret, value string) bool {
	return !sessionExpiry(secret, value).IsZero() && !sessionIsRevoked(secret, value)
}

// sessionExpiry returns only the expiry of a signed, currently valid session.
func sessionExpiry(secret, value string) time.Time {
	if expiry := signedSessionExpiry(secret, value); time.Now().Before(expiry) {
		return expiry
	}
	return time.Time{}
}

// signedSessionExpiry returns the expiry of a signed session, also when it has passed.
func signedSessionExpiry(secret, value string) time.Time {
	if secret == "" {
		return time.Time{}
	}
	parts := strings.SplitN(value, ".", 2)
	if len(parts) != 2 {
		return time.Time{}
	}
	payloadEnc, sig := parts[0], parts[1]

	// Verify HMAC
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(payloadEnc))
	expectedSig := hex.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(sig), []byte(expectedSig)) {
		return time.Time{}
	}

	// Decode and check expiry
	payloadBytes, err := base64.URLEncoding.DecodeString(payloadEnc)
	if err != nil {
		return time.Time{}
	}
	var expires int64
	if _, err := fmt.Sscanf(string(payloadBytes), "user|%d", &expires); err != nil {
		return time.Time{}
	}
	return time.Unix(expires, 0)
}

func issueDesktopEmbedToken(secret, rawPath string, now time.Time) (string, error) {
	if strings.TrimSpace(secret) == "" {
		return "", fmt.Errorf("desktop embed token secret is required")
	}
	normalizedPath, err := normalizeDesktopEmbedPath(rawPath)
	if err != nil {
		return "", err
	}
	return issueDesktopEmbedTokenForPath(secret, normalizedPath, now)
}

func issueDesktopEmbedResourceToken(secret, rawPath string, now time.Time) (string, error) {
	if strings.TrimSpace(secret) == "" {
		return "", fmt.Errorf("desktop embed token secret is required")
	}
	resourcePath := strings.TrimSpace(rawPath)
	if u, err := url.Parse(resourcePath); err == nil && u.Path != "" {
		resourcePath = u.Path
	}
	if !isDesktopEmbedResourcePath(resourcePath) {
		return "", fmt.Errorf("desktop embed resource path is not allowed")
	}
	return issueDesktopEmbedTokenForPath(secret, resourcePath, now)
}

func issueDesktopEmbedTokenForPath(secret, tokenPath string, now time.Time) (string, error) {
	payload := desktopEmbedTokenPayload{
		Path:    tokenPath,
		Expires: now.Add(desktopEmbedTokenTTL).Unix(),
	}
	return signDesktopEmbedPayload(secret, payload)
}

func signDesktopEmbedPayload(secret string, payload desktopEmbedTokenPayload) (string, error) {
	payloadJSON, err := json.Marshal(payload)
	if err != nil {
		return "", fmt.Errorf("marshal desktop embed token: %w", err)
	}
	payloadPart := base64.RawURLEncoding.EncodeToString(payloadJSON)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(payloadPart))
	signaturePart := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return payloadPart + "." + signaturePart, nil
}

func parseDesktopEmbedToken(token, secret string, now time.Time) (desktopEmbedTokenPayload, bool) {
	var payload desktopEmbedTokenPayload
	if strings.TrimSpace(secret) == "" {
		return payload, false
	}
	token = strings.TrimSpace(token)
	if token == "" {
		return payload, false
	}
	parts := strings.Split(token, ".")
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return payload, false
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(parts[0]))
	wantSig := mac.Sum(nil)
	gotSig, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil || !hmac.Equal(gotSig, wantSig) {
		return payload, false
	}
	payloadJSON, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return payload, false
	}
	if err := json.Unmarshal(payloadJSON, &payload); err != nil {
		return payload, false
	}
	if payload.Expires <= now.Unix() {
		return payload, false
	}
	return payload, true
}

func validDesktopEmbedToken(r *http.Request, secret string, now time.Time) bool {
	if r == nil || !strings.HasPrefix(r.URL.Path, "/files/desktop/") {
		return false
	}
	payload, ok := parseDesktopEmbedToken(desktopTicketFromRequest(r), secret, now)
	if !ok {
		return false
	}
	requestPath, err := normalizeDesktopEmbedPath(strings.TrimPrefix(r.URL.Path, "/files/desktop/"))
	if err != nil {
		return false
	}
	return payload.Path == requestPath
}

func validDesktopEmbedAppSiblingToken(r *http.Request, secret string, now time.Time) bool {
	if r == nil || !strings.HasPrefix(r.URL.Path, "/files/desktop/") {
		return false
	}
	payload, ok := parseDesktopEmbedToken(desktopTicketFromRequest(r), secret, now)
	if !ok {
		return false
	}
	embedPath, err := normalizeDesktopEmbedPath(payload.Path)
	if err != nil || !strings.HasPrefix(embedPath, "Apps/") {
		return false
	}
	embedBase := strings.ToLower(pathpkg.Base(embedPath))
	if embedBase != "index.html" && embedBase != "index.htm" {
		return false
	}
	appDir := pathpkg.Dir(embedPath)
	requestPath, err := normalizeDesktopEmbedPath(strings.TrimPrefix(r.URL.Path, "/files/desktop/"))
	if err != nil {
		return false
	}
	if requestPath == embedPath {
		return true
	}
	if !strings.HasPrefix(requestPath, appDir+"/") {
		return false
	}
	return isDesktopEmbedSiblingAssetPath(requestPath)
}

func isDesktopEmbedSiblingAssetPath(requestPath string) bool {
	ext := strings.ToLower(pathpkg.Ext(strings.TrimSpace(requestPath)))
	switch ext {
	case ".js", ".mjs", ".css", ".wasm", ".woff", ".woff2", ".ttf", ".otf", ".json",
		".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".ico", ".svg", ".glb":
		return true
	default:
		return false
	}
}

func validDesktopEmbedResourceToken(r *http.Request, secret string, now time.Time) bool {
	if r == nil || !isSafeMethod(r.Method) || !isDesktopEmbedResourcePath(r.URL.Path) {
		return false
	}
	token := desktopTicketFromRequest(r)
	payload, ok := parseDesktopEmbedToken(token, secret, now)
	if !ok {
		return false
	}
	return payload.Path == r.URL.Path
}

func isDesktopEmbedResourcePath(requestPath string) bool {
	return strings.HasPrefix(requestPath, "/api/3d-printers/") && strings.HasSuffix(requestPath, "/camera/stream")
}

func desktopEmbedPathCanLoadResource(desktopPath string) bool {
	if !strings.HasPrefix(desktopPath, "Apps/") && !strings.HasPrefix(desktopPath, "Widgets/") {
		return false
	}
	return strings.EqualFold(pathpkg.Ext(desktopPath), ".html")
}

func normalizeDesktopEmbedPath(rawPath string) (string, error) {
	p := strings.TrimSpace(rawPath)
	if p == "" {
		return "", fmt.Errorf("desktop embed path is required")
	}
	p = strings.TrimPrefix(p, "/files/desktop/")
	unescaped, err := url.PathUnescape(strings.ReplaceAll(p, "\\", "/"))
	if err != nil {
		return "", fmt.Errorf("decode desktop embed path: %w", err)
	}
	for _, segment := range strings.Split(unescaped, "/") {
		if segment == ".." {
			return "", fmt.Errorf("desktop embed path escapes workspace")
		}
	}
	cleaned := strings.TrimPrefix(pathpkg.Clean("/"+unescaped), "/")
	if cleaned == "" || cleaned == "." || strings.HasPrefix(cleaned, "../") || cleaned == ".." {
		return "", fmt.Errorf("desktop embed path escapes workspace")
	}
	for _, segment := range strings.Split(cleaned, "/") {
		if segment == ".." || strings.Contains(segment, `\`) {
			return "", fmt.Errorf("desktop embed path escapes workspace")
		}
	}
	return cleaned, nil
}

// SetSessionCookie writes a signed, HttpOnly session cookie to the response.
// The Secure flag is automatically set when the request is over HTTPS.
func SetSessionCookie(w http.ResponseWriter, r *http.Request, secret string, timeout time.Duration) {
	expiry := time.Now().Add(timeout)
	setSessionCookie(w, r, createSessionValue(secret, expiry), expiry)
}

func setSessionCookie(w http.ResponseWriter, r *http.Request, value string, expiry time.Time) {
	cookie := &http.Cookie{
		Name:     sessionCookieName,
		Value:    value,
		Path:     "/",
		Expires:  expiry,
		HttpOnly: true,
		SameSite: http.SameSiteStrictMode,
	}

	// Set Secure flag if request is HTTPS (direct or via proxy)
	if IsSecureRequest(r) {
		cookie.Secure = true
	}

	http.SetCookie(w, cookie)
}

func clearSessionCookieVariant(w http.ResponseWriter, secure bool) {
	cookie := &http.Cookie{
		Name:     sessionCookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		Expires:  time.Unix(0, 0),
		HttpOnly: true,
		SameSite: http.SameSiteStrictMode,
	}
	cookie.Secure = secure
	http.SetCookie(w, cookie)
}

// ClearSessionCookie expires the session cookie immediately.
// We expire both insecure and secure variants so logout remains reliable when
// users switch between plain HTTP and HTTPS/Tailscale access on the same host.
func ClearSessionCookie(w http.ResponseWriter, r *http.Request) {
	clearSessionCookieVariant(w, false)
	if IsSecureRequest(r) {
		clearSessionCookieVariant(w, true)
	}
}

// IsAuthenticated returns true if the request carries a valid session cookie.
func IsAuthenticated(r *http.Request, secret string) bool {
	if secret == "" {
		return false
	}
	cookie, err := r.Cookie(sessionCookieName)
	if err != nil {
		return false
	}
	return validateSessionValue(secret, cookie.Value)
}

// requireAdminUnlessGET applies requireAdmin to mutating requests while leaving
// read-only GET/HEAD/OPTIONS traffic unchanged.
func requireAdminUnlessGET(s *Server, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
			next.ServeHTTP(w, r)
		default:
			requireAdmin(s, next).ServeHTTP(w, r)
		}
	})
}

// requestHasAdmin is the in-handler form of requireAdmin's Bearer check: a Bearer
// token must validate with the "admin" scope; any other request that already got
// past authentication (browser session or auth disabled) is the built-in admin.
func requestHasAdmin(s *Server, r *http.Request) bool {
	rawToken, isBearer := bearerCredential(r.Header.Get("Authorization"))
	if !isBearer {
		return true
	}
	if s == nil || rawToken == "" {
		return false
	}
	tm := s.currentTokenManager()
	if tm == nil {
		return false
	}
	_, ok := tm.Validate(rawToken, "admin")
	return ok
}

// requireAdmin protects destructive/admin endpoints. Browser sessions are the
// built-in admin identity; API Bearer tokens must explicitly carry admin scope.
func requireAdmin(s *Server, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if rawToken, isBearer := bearerCredential(r.Header.Get("Authorization")); isBearer {
			var tm *security.TokenManager
			if s != nil {
				tm = s.currentTokenManager()
			}
			if rawToken != "" && tm != nil {
				if _, ok := tm.Validate(rawToken, "admin"); ok {
					next.ServeHTTP(w, r)
					return
				}
			}
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusForbidden)
			w.Write([]byte(`{"error":"admin_required","message":"Admin scope is required for this endpoint."}`))
			return
		}

		authEnabled := false
		sessionSecret := ""
		if s != nil && s.Cfg != nil {
			s.CfgMu.RLock()
			authEnabled = s.Cfg.Auth.Enabled
			sessionSecret = s.Cfg.Auth.SessionSecret
			s.CfgMu.RUnlock()
		}
		if !authEnabled {
			next.ServeHTTP(w, r)
			return
		}
		if IsAuthenticated(r, sessionSecret) {
			next.ServeHTTP(w, r)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		w.Write([]byte(`{"error":"unauthorized","redirect":"/auth/login"}`))
	})
}

func isAdminProtectedPath(path string) bool {
	if path == "/api/push/subscribe" || path == "/api/push/unsubscribe" {
		return true
	}
	if path == mailReceiptsRoute || strings.HasPrefix(path, mailReceiptsRoute+"/") {
		return true
	}
	if path == "/api/rustfs" || strings.HasPrefix(path, "/api/rustfs/") {
		return true
	}
	if path == "/api/self-tests" || strings.HasPrefix(path, "/api/self-tests/") {
		return true
	}
	if path == "/api/personality/legacy" || path == "/api/personality/legacy/review" {
		return true
	}
	switch path {
	case "/api/learnings", "/api/desktop/learnings", "/api/code-graph", "/api/desktop/code-graph":
		return true
	}
	if strings.HasPrefix(path, "/api/llm-router/") {
		return true
	}
	if path == "/api/dashboard/audit" || strings.HasPrefix(path, "/api/dashboard/audit/") ||
		path == "/api/dashboard/cronjobs" || strings.HasPrefix(path, "/api/dashboard/cronjobs/") ||
		path == "/api/operational-issues" || strings.HasPrefix(path, "/api/operational-issues/") ||
		path == "/api/cron" || strings.HasPrefix(path, "/api/cron/") ||
		path == "/api/dashboard/memory/curation/apply" ||
		path == "/api/dashboard/memory/hygiene/apply" ||
		path == "/api/dashboard/memory/reflection/run" ||
		path == "/api/memory/conflicts/resolve" ||
		strings.HasPrefix(path, "/api/local-llm/") ||
		strings.HasPrefix(path, "/api/decisions/") ||
		strings.HasPrefix(path, "/api/local-wikipedia/") ||
		strings.HasPrefix(path, "/api/music-generation/") ||
		strings.HasPrefix(path, "/api/assets/") ||
		strings.HasPrefix(path, "/api/bluetooth/") ||
		path == "/api/network-shares" ||
		strings.HasPrefix(path, "/api/network-shares/") ||
		path == "/api/speech-lab/capability" ||
		path == "/api/speech-lab/catalog" ||
		path == "/api/speech-lab/suggestions" ||
		path == "/api/speech-lab/stack" ||
		strings.HasPrefix(path, "/api/speech-lab/deployment") ||
		strings.HasPrefix(path, "/api/sip/") ||
		(strings.HasPrefix(path, "/api/dashboard/memory/curation/") && path != "/api/dashboard/memory/curation/dry-run") {
		return true
	}
	switch path {
	case "/api/admin/stop",
		"/api/backup/create",
		"/api/backup/import",
		"/api/backup/restore-status",
		"/api/backup/estimate",
		"/api/backup/report",
		"/api/debug/kg-file-sync-cleanup",
		"/api/media-conversion/test",
		"/api/proxy/destroy",
		"/api/vault":
		return true
	default:
		return false
	}
}

// ── Rate Limiting ────────────────────────────────────────────────────────────

type loginRecord struct {
	mu          sync.Mutex
	count       int
	lockedUntil time.Time
	lastSeen    time.Time
}

var (
	loginMu      sync.Mutex
	loginRecords = make(map[string]*loginRecord)
)

func getLoginRecord(ip string) *loginRecord {
	loginMu.Lock()
	defer loginMu.Unlock()
	if r, ok := loginRecords[ip]; ok {
		return r
	}
	if len(loginRecords) >= 4096 {
		cleanupLoginRecordsLocked(time.Now())
	}
	r := &loginRecord{lastSeen: time.Now()}
	// Unknown source addresses cannot grow this table without bound. The
	// separate account budget still limits distributed guessing.
	if len(loginRecords) < 4096 {
		loginRecords[ip] = r
	}
	return r
}

func cleanupLoginRecordsLocked(now time.Time) {
	for key, record := range loginRecords {
		record.mu.Lock()
		expired := now.After(record.lockedUntil) && (record.lastSeen.IsZero() || now.Sub(record.lastSeen) > time.Hour)
		record.mu.Unlock()
		if expired {
			delete(loginRecords, key)
		}
	}
}

func loginScopeKey(scope, value string) string {
	return scope + ":" + value
}

// IsLockedOut returns true if the IP is currently in a lockout period.
func IsLockedOut(ip string) bool {
	r := getLoginRecord(ip)
	r.mu.Lock()
	defer r.mu.Unlock()
	if !r.lastSeen.IsZero() && time.Since(r.lastSeen) > time.Hour && time.Now().After(r.lockedUntil) {
		r.count = 0
		r.lockedUntil = time.Time{}
	}
	return time.Now().Before(r.lockedUntil)
}

// IsLockedOutAny returns true if any provided rate-limit key is locked.
func IsLockedOutAny(keys ...string) bool {
	for _, key := range keys {
		if key != "" && IsLockedOut(key) {
			return true
		}
	}
	return false
}

// RecordFailedLogin records a failed attempt and triggers lockout when threshold is reached.
func RecordFailedLogin(ip string, maxAttempts, lockoutMinutes int) {
	r := getLoginRecord(ip)
	r.mu.Lock()
	defer r.mu.Unlock()
	if maxAttempts <= 0 {
		maxAttempts = 5
	}
	if lockoutMinutes <= 0 {
		lockoutMinutes = 15
	}
	if !r.lastSeen.IsZero() && time.Since(r.lastSeen) > time.Hour && time.Now().After(r.lockedUntil) {
		r.count = 0
	}
	r.lastSeen = time.Now()
	// If lockout has expired, reset counter
	if !r.lockedUntil.IsZero() && time.Now().After(r.lockedUntil) {
		r.count = 0
		r.lockedUntil = time.Time{}
	}
	r.count++
	if r.count >= maxAttempts {
		r.lockedUntil = time.Now().Add(time.Duration(lockoutMinutes) * time.Minute)
		r.count = 0
	}
}

// RecordFailedLoginForKeys records a failed attempt for all provided scopes.
func RecordFailedLoginForKeys(maxAttempts, lockoutMinutes int, keys ...string) {
	for _, key := range keys {
		if key != "" {
			RecordFailedLogin(key, maxAttempts, lockoutMinutes)
		}
	}
}

// ClearLoginRecord removes login failure tracking for an IP (on successful login).
func ClearLoginRecord(ip string) {
	loginMu.Lock()
	defer loginMu.Unlock()
	delete(loginRecords, ip)
}

// startLoginRecordCleaner starts a background goroutine that periodically removes
// expired rate-limit records to prevent unbounded map growth.
func startLoginRecordCleaner(shutdownCh <-chan struct{}) {
	go func() {
		ticker := time.NewTicker(1 * time.Hour)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				loginMu.Lock()
				now := time.Now()
				cleanupLoginRecordsLocked(now)
				loginMu.Unlock()
			case <-shutdownCh:
				return
			}
		}
	}()
}

// ClearLoginRecords removes rate-limit tracking for all provided scopes.
func ClearLoginRecords(keys ...string) {
	loginMu.Lock()
	defer loginMu.Unlock()
	for _, key := range keys {
		if key != "" {
			delete(loginRecords, key)
		}
	}
}

// LoginBackoffDelay returns a small progressive delay for repeated failed logins.
func LoginBackoffDelay(keys ...string) time.Duration {
	maxCount := 0
	for _, key := range keys {
		if key == "" {
			continue
		}
		r := getLoginRecord(key)
		r.mu.Lock()
		count := r.count
		locked := time.Now().Before(r.lockedUntil)
		r.mu.Unlock()
		if locked {
			return 2 * time.Second
		}
		if count > maxCount {
			maxCount = count
		}
	}
	if maxCount <= 0 {
		return 0
	}
	delay := time.Duration(maxCount) * 250 * time.Millisecond
	if delay > 2*time.Second {
		return 2 * time.Second
	}
	return delay
}

// ClientIP extracts the real client IP from the request.
// Forwarded addresses are accepted only after trustedProxyMiddleware verified
// the immediate peer; behindProxy alone never grants that trust.
func ClientIP(r *http.Request, behindProxy bool) string {
	if behindProxy && trustedForwardedRequest(r) {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			if ip := net.ParseIP(strings.TrimSpace(xff)); ip != nil {
				return ip.String()
			}
		}
	}
	return remoteIP(r.RemoteAddr)
}

// ── Auth Middleware ──────────────────────────────────────────────────────────

// Session-auth exemptions match either an exact path or a subtree prefix that
// ends in "/". Plain prefixes are not allowed: "/api/health" must not open
// "/api/health/discord".
//
// NOTE: /api/personalities is intentionally NOT exempt — personality profile
// names are internal information and the login page does not need them.
// The setup wizard (/setup) calls this endpoint but auth is auto-disabled when no
// password is configured, so the setup flow still works without a bypass here.
var authBypassExactPaths = map[string]bool{
	"/auth/login":                        true,
	"/auth/logout":                       true,
	"/api/health":                        true,
	"/api/ready":                         true,
	"/api/i18n":                          true,
	"/api/auth/status":                   true,
	"/api/auth/logout":                   true,
	"/auth/webauthn/client.js":           true,
	"/auth/webauthn/login/begin":         true,
	"/auth/webauthn/login/finish":        true,
	"/api/security/status":               true,
	"/api/setup":                         true,
	"/api/openrouter/models":             true,
	"/api/composio/callback":             true,
	"/api/oauth/callback":                true,
	"/api/desktop/mailer/oauth/callback": true, // One-use OAuth state and a bound temporary cookie authorize the callback.
	"/api/remote/ws":                     true, // Remote agent WebSocket — has its own key-based auth
	"/api/agodesk/ws":                    true, // agodesk WebSocket — performs pairing inside the socket protocol
	"/api/invasion/ws":                   true, // Egg WebSocket — has its own HMAC-based auth handshake
	"/mcp":                               true, // MCP endpoint — Bearer token or session checked by the handler
	"/api/space-agent/bridge/messages":   true, // Space Agent bridge has its own Bearer token auth
	"/api/cyd/snapshot":                  true, // CYD device snapshot — Bearer scope cyd
	"/api/cyd/heartbeat":                 true, // CYD device heartbeat — Bearer scope cyd
	"/api/cyd/ack":                       true, // CYD overlay dismiss — Bearer scope cyd
	"/api/cyd/ws":                        true, // CYD WebSocket — Bearer scope cyd
	"/api/cyd/persona":                   true, // CYD persona portrait — Bearer scope cyd
	"/setup":                             true,
	"/shared.css":                        true,
	"/shared-variables.css":              true,
	"/shared-utilities.css":              true,
	"/shared-components.css":             true,
	"/shared-animations.css":             true,
	"/shared.js":                         true,
	"/site.webmanifest":                  true,
	"/sw.js":                             true,
	"/tailwind.min.js":                   true,
	"/chart.min.js":                      true,
}

// authBypassSubtrees are public path subtrees: static UI code without secrets,
// or handlers that authenticate every request themselves.
// Static media files (audio, images, documents) are NOT exempt: they are served
// as sub-resources of authenticated pages and may expose user-generated content.
var authBypassSubtrees = []string{
	"/api/setup/",
	"/api/agodesk/tts/",              // agodesk TTS assets — limited to cached TTS audio filenames
	"/api/agodesk/media/",            // agodesk media assets — limited to explicit media buckets by the handler
	"/api/agodesk/knowledge/upload/", // signed AgoDesk knowledge uploads authenticate inside the handler
	"/api/game-maker/preview/",       // short-lived project-scoped token is validated by the preview handler
	codeStudioPreviewPrefix,          // Code Studio HTML preview: the stateless workspace token in the path is validated by the handler
	homepageStudioPreviewPrefix,      // Homepage Studio validates a signed site/output capability on every asset request
	"/api/cyd/speak/",                // CYD sanoTTS PCM — Bearer scope cyd
	"/api/cyd-creator/device/",       // CYD Creator device endpoints — device token checked by every handler
	"/webhook/",                      // webhook receiver — per-webhook bound token or HMAC signature
	storeLLMRelayAuthPrefix,          // Store LLM relay (/api/store-llm/deeptutor/v1/) — authenticates every request itself with the app's Store token
	"/css/",
	"/fonts/",
	"/img/",
	"/js/", // All front-end JS is static UI code with no secrets; data access is enforced via auth-protected API endpoints
	"/cfg/",
}

var publicUIAssetPaths = map[string]bool{
	"/apple-touch-icon.png":         true,
	"/aurago_logo_dark.webp":        true,
	"/aurago_logo.webp":             true,
	"/favicon-96x96.png":            true,
	"/favicon.ico":                  true,
	"/favicon.svg":                  true,
	"/web-app-manifest-192x192.png": true,
	"/web-app-manifest-512x512.png": true,
	"/wood.jpg":                     true,
}

func isPublicUIAssetPath(path string) bool {
	return publicUIAssetPaths[path]
}

// matchesExactOrSubtree reports whether path is listed exactly or lies inside
// one of the "/"-terminated subtrees.
func matchesExactOrSubtree(path string, exact map[string]bool, subtrees []string) bool {
	if exact[path] {
		return true
	}
	for _, prefix := range subtrees {
		if strings.HasPrefix(path, prefix) {
			return true
		}
	}
	return false
}

func isAuthBypassed(path string) bool {
	// The relay prefix is a plain string prefix below, so refuse any path that
	// could be normalized, decoded or routed to another handler first.
	if strings.HasPrefix(path, storeLLMRelayAuthPrefix) && !isStoreLLMRelayPath(path) {
		return false
	}
	return matchesExactOrSubtree(path, authBypassExactPaths, authBypassSubtrees) || isPublicUIAssetPath(path)
}

// isRuViewUIAssetPath is the pinned RuView UI. Safe reads skip the session
// because an opaque frame cannot send the cookie. Other RuView routes stay
// authenticated. The match is a directory prefix, so /api/ruview/ui-extra does
// not qualify, and a dot-dot or encoded slash cannot climb out.
func isRuViewUIAssetPath(p string) bool {
	if strings.ContainsAny(p, "\\%\x00") || strings.Contains(p, "..") {
		return false
	}
	return strings.HasPrefix(p, "/api/ruview/ui/") || strings.HasPrefix(p, "/api/desktop/integrations/ruview/ui/")
}

// registerTelnyxWebhookPath records the exact path the Telnyx handler was
// mounted on at startup. The bypass follows the mounted handler, never the
// live config, so a later config edit cannot open another route.
func (s *Server) registerTelnyxWebhookPath(path string) {
	s.telnyxWebhookPath.Store(&path)
}

func (s *Server) isTelnyxWebhookIngress(path string) bool {
	registered := s.telnyxWebhookPath.Load()
	return registered != nil && *registered != "" && path == *registered
}

// noPasswordExactPaths and noPasswordSubtrees list the only paths reachable
// when auth is enabled but no password has been configured yet. Everything else
// is hard-blocked, so the server is never openly accessible while auth is
// "enabled" but the vault is missing or the password was lost.
var noPasswordExactPaths = map[string]bool{
	"/auth/login":                  true,
	"/img/chat-ui-icons/robot.png": true, // setup page brand lockup
	"/auth/logout":                 true,
	"/api/auth/status":             true,
	"/api/auth/logout":             true,
	"/api/auth/password":           true, // allows setting the initial password
	"/api/security/status":         true,
	"/api/setup":                   true,
	"/api/i18n":                    true,
	"/api/personalities":           true,
	"/api/openrouter/models":       true,
	"/api/ready":                   true, // readiness probe (healthcheck, setup page); reveals only readiness + asset-set id
	"/setup":                       true,
	"/shared.css":                  true,
	"/shared-variables.css":        true,
	"/shared-utilities.css":        true,
	"/shared-components.css":       true,
	"/shared-animations.css":       true,
	"/shared.js":                   true,
	"/site.webmanifest":            true,
	"/sw.js":                       true,
}

var noPasswordSubtrees = []string{
	"/api/setup/",
	"/css/",
	"/fonts/",
	"/js/",
	"/cfg/",
}

func isAllowedWithoutPassword(path string) bool {
	return matchesExactOrSubtree(path, noPasswordExactPaths, noPasswordSubtrees) || isPublicUIAssetPath(path)
}

func requiresPasswordBootstrap(cfg *config.Config) bool {
	return cfg != nil && cfg.Auth.Enabled && cfg.Auth.PasswordHash == ""
}

func setupWizardRedirectTarget(s *Server) string {
	if s == nil || s.Cfg == nil {
		return "/setup"
	}
	if requiresPasswordBootstrap(s.Cfg) {
		return "/setup"
	}
	if needsSetup(s.Cfg) {
		return "/setup"
	}
	return "/auth/login"
}

// authMiddleware wraps a handler and enforces session authentication when
// auth.enabled is true. API paths return 401 JSON; browser paths redirect to /auth/login.
func authMiddleware(s *Server, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		dropForeignFrameLogin(r)
		if _, _, ok := validateInternalChatHeaders(r, s); !ok {
			writeInvalidInternalChatHeaders(w)
			return
		}
		s.CfgMu.RLock()
		enabled := s.Cfg.Auth.Enabled
		secret := s.Cfg.Auth.SessionSecret
		passwordHash := s.Cfg.Auth.PasswordHash
		requireOriginHeader := s.Cfg.Auth.RequireOriginHeader
		s.CfgMu.RUnlock()

		// SECURITY: if auth is enabled but no password is set, the server is locked down.
		// Only the minimal endpoints required to set a password remain accessible.
		// There is NO bypass — auth.enabled = true means the server is protected, period.
		if enabled && passwordHash == "" {
			s.lockdownLogOnce.Do(func() {
				s.Logger.Error("[Auth] LOCKDOWN: authentication is enabled but no password is available; configure an admin password to restore access")
			})
			if isAllowedWithoutPassword(r.URL.Path) {
				next.ServeHTTP(w, r)
				return
			}
			if strings.HasPrefix(r.URL.Path, "/api/") || strings.HasPrefix(r.URL.Path, "/v1/") {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusServiceUnavailable)
				w.Write([]byte(`{"error":"server_locked","message":"Auth is enabled but no password is set. Access is blocked until a password is configured."}`))
				return
			}
			http.Redirect(w, r, setupWizardRedirectTarget(s), http.StatusTemporaryRedirect)
			return
		}

		// The Store LLM relay (token-gated) is also reached by containers under the
		// Docker host alias; no other route gains that Host.
		if !enabled && !s.rebindingSafeHost(r) && !storeLLMRelayHostAllowed(r) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"error":"login_required_for_host","message":"Enable login or open AuraGo using an IP address, localhost, or a configured host name."}`))
			return
		}

		// Disabling login must not let opaque previews or foreign browser pages write
		// to the host. Headerless native clients retain that workflow on trusted hosts.
		if !enabled && !isSafeMethod(r.Method) && (r.Header.Get("Origin") != "" || r.Header.Get("Referer") != "") && !checkCSRFOrigin(r) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"error":"csrf_check_failed","message":"Request origin does not match server host."}`))
			return
		}

		if !enabled || isAuthBypassed(r.URL.Path) || s.isTelnyxWebhookIngress(r.URL.Path) || (isSafeMethod(r.Method) && (security.ValidCastMediaTicket(r.URL, time.Now()) || isRuViewUIAssetPath(r.URL.Path))) {
			next.ServeHTTP(w, r)
			return
		}

		now := time.Now()
		if validDesktopEmbedToken(r, secret, now) || validDesktopEmbedAppSiblingToken(r, secret, now) || validDesktopEmbedResourceToken(r, secret, now) || validDesktopAppTicketRequest(r, secret, now) {
			next.ServeHTTP(w, r)
			return
		}

		// Internal self-calls (missions, cron follow-ups) originate from loopback and carry
		// the X-Internal-FollowUp header together with a per-process crypto token.
		// Both checks are required: IP prevents token leakage from outside, token prevents
		// any local process from bypassing auth without knowledge of the token.
		if r.Header.Get("X-Internal-FollowUp") == "true" && isValidInternalLoopbackToken(r, s.internalToken) {
			next.ServeHTTP(w, r)
			return
		}

		// A scoped broker capability authenticates only the tool bridge route.
		if _, ok := s.bridgeGrant(r, false); ok {
			next.ServeHTTP(w, r)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/internal/missions/") && isValidInternalLoopbackToken(r, s.internalToken) {
			next.ServeHTTP(w, r)
			return
		}

		if raw, present := bearerCredential(r.Header.Get("Authorization")); present {
			if !validRouteBearer(s, raw, r.URL.Path, r.Method) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusForbidden)
				_, _ = w.Write([]byte(`{"error":"invalid_bearer_scope"}`))
				return
			}
			next.ServeHTTP(w, r)
			return
		}

		if IsAuthenticated(r, secret) {
			// CSRF: reject state-changing requests whose Origin does not match our host.
			if !isSafeMethod(r.Method) && !checkCSRFOriginWithPolicy(r, requireOriginHeader) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusForbidden)
				w.Write([]byte(`{"error":"csrf_check_failed","message":"Request origin does not match server host."}`))
				return
			}
			// Prevent browser from caching authenticated pages.
			// Without this, pressing Back after logout shows the cached page.
			w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate, private")
			w.Header().Set("Pragma", "no-cache")
			next.ServeHTTP(w, r)
			return
		}

		// JSON API or SSE stream: return 401
		if strings.HasPrefix(r.URL.Path, "/api/") || strings.HasPrefix(r.URL.Path, "/v1/") || r.URL.Path == "/events" {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			w.Write([]byte(`{"error":"unauthorized","redirect":"/auth/login"}`))
			return
		}

		// Browser: redirect to login with return path
		target := "/auth/login"
		if r.URL.Path != "/" {
			target += "?redirect=" + url.QueryEscape(r.URL.RequestURI())
		}
		http.Redirect(w, r, target, http.StatusTemporaryRedirect)
	})
}

var internalMissionIDPattern = regexp.MustCompile(`^[A-Za-z0-9._:-]+$`)

// validateInternalChatHeaders establishes the trust boundary for headers that
// change chat-loop behavior. It is deliberately independent of web auth: a
// valid browser session must not be able to forge a mission or follow-up turn.
func validateInternalChatHeaders(r *http.Request, s *Server) (followUp bool, missionID string, valid bool) {
	if r == nil {
		return false, "", true
	}
	followUpHeader := strings.TrimSpace(r.Header.Get("X-Internal-FollowUp"))
	missionID = strings.TrimSpace(r.Header.Get("X-Mission-ID"))
	if followUpHeader == "" && missionID == "" {
		return false, "", true
	}
	if followUpHeader != "true" || s == nil || !isValidInternalLoopbackToken(r, s.internalToken) {
		return false, "", false
	}
	if missionID != "" && (len(missionID) > 128 || !internalMissionIDPattern.MatchString(missionID)) {
		return false, "", false
	}
	return true, missionID, true
}

func writeInvalidInternalChatHeaders(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusForbidden)
	_ = json.NewEncoder(w).Encode(map[string]string{
		"error":   "invalid_internal_chat_headers",
		"message": "Internal chat control headers require a valid loopback process token.",
	})
}

func isValidInternalLoopbackToken(r *http.Request, token string) bool {
	if r == nil || token == "" {
		return false
	}
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	if host != "127.0.0.1" && host != "::1" && !strings.HasPrefix(host, "127.") {
		return false
	}
	reqTok := r.Header.Get("X-Internal-Token")
	if reqTok == "" {
		return false
	}
	return hmac.Equal([]byte(reqTok), []byte(token))
}

// ── Helpers ──────────────────────────────────────────────────────────────────

// isSafeMethod returns true for HTTP methods that are read-only and cannot cause state changes.
func isSafeMethod(method string) bool {
	switch method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		return true
	}
	return false
}

// checkCSRFOrigin validates that the request Origin header matches the server's host.
// Returns true (allow) when:
//   - The Origin header is absent (non-browser clients, or same-origin requests
//     where some browsers omit it for first-party fetches).
//   - The Origin host matches the Host header (or X-Forwarded-Host when behind a proxy).
//
// An attacker-controlled page on a different origin cannot forge matching cookies with
// SameSite=Strict, but this check adds defence-in-depth for edge cases.
//
// Security note: when using Referer-based fallback, an attacker on the same HTTP host
// could potentially bypass this check. The SameSite=Strict cookie attribute provides
// the primary protection. For high-security deployments, consider requiring the Origin
// header and rejecting requests without it.
func checkCSRFOrigin(r *http.Request) bool {
	return checkCSRFOriginWithPolicy(r, false)
}

func checkCSRFOriginWithPolicy(r *http.Request, requireOriginHeader bool) bool {
	originHeader := r.Header.Get("Origin")
	if originHeader == "" {
		if requireOriginHeader {
			return false
		}
		referer := r.Header.Get("Referer")
		if referer == "" {
			return false
		}
		parsedReferer, err := url.Parse(referer)
		return err == nil && requestOriginMatches(r, parsedReferer.Scheme+"://"+parsedReferer.Host)
	}
	return requestOriginMatches(r, originHeader)
}

// bearerScheme reports whether header uses the HTTP Bearer scheme. The scheme
// name is case-insensitive (RFC 7235) and must be followed by a space, a tab or
// nothing; rest is the trimmed remainder after the scheme name.
func bearerScheme(header string) (rest string, ok bool) {
	const scheme = "Bearer"
	header = strings.TrimSpace(header)
	if len(header) < len(scheme) || !strings.EqualFold(header[:len(scheme)], scheme) {
		return "", false
	}
	remainder := header[len(scheme):]
	if remainder != "" && remainder[0] != ' ' && remainder[0] != '\t' {
		return "", false
	}
	return strings.TrimSpace(remainder), true
}

// bearerCredential returns the single Bearer credential. present is true for
// every Bearer header; a missing or multi-part credential yields "". Every
// Authorization: Bearer check in this package goes through this function or
// bearerScheme.
func bearerCredential(header string) (string, bool) {
	rest, ok := bearerScheme(header)
	if !ok {
		return "", false
	}
	fields := strings.Fields(rest)
	if len(fields) != 1 {
		return "", true
	}
	return fields[0], true
}

func validRouteBearer(s *Server, token, path, method string) bool {
	if token == "" || s == nil {
		return false
	}
	tm := s.currentTokenManager()
	if tm == nil {
		return false
	}
	if isAdminProtectedPath(path) {
		_, ok := tm.Validate(token, "admin")
		return ok
	}
	if isDesktopScopedAPIPath(path) {
		if strings.HasPrefix(path, "/api/desktop/chat") || strings.HasPrefix(path, "/api/desktop/logs/") || strings.HasPrefix(path, "/api/desktop/mailer/") {
			return desktopTokenHasScope(s, token, desktopScopeAdmin)
		}
		if isFlowsAPIPath(path) {
			return desktopTokenHasScope(s, token, flowsRequiredScope(method, flowsPathParts(path)))
		}
		if isFlowBlocksAPIPath(path) {
			return desktopTokenHasScope(s, token, flowBlocksRequiredScope(method))
		}
		if isFlowFoldersAPIPath(path) {
			return desktopTokenHasScope(s, token, flowFoldersRequiredScope(method))
		}
		if isCYDCreatorAPIPath(path) {
			return desktopTokenHasScope(s, token, cydCreatorBearerScope(method, path))
		}
		if strings.HasPrefix(path, "/api/forma/") {
			return desktopTokenHasScope(s, token, formaBearerScope(method, path))
		}
		if chibiImportPreview(method, path) {
			return desktopTokenHasScope(s, token, desktopScopeRead)
		}
		return desktopTokenHasScope(s, token, desktopMethodScope(method))
	}
	if strings.HasPrefix(path, "/api/go2rtc/") {
		if _, ok := tm.Validate(token, "admin"); ok {
			return true
		}
		if strings.HasPrefix(path, "/api/go2rtc/talk/") {
			_, ok := tm.Validate(token, go2RTCTalkScope)
			return ok
		}

		if isSafeMethod(method) {
			_, ok := tm.Validate(token, go2RTCViewScope)
			return ok
		}
		return false
	}
	_, ok := tm.Validate(token, "admin")
	return ok
}

// GenerateRandomHex returns a cryptographically random hex string of n bytes (2n hex chars).
func GenerateRandomHex(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}
