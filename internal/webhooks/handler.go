package webhooks

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha1"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"strings"
	gosync "sync"
	"time"

	"aurago/internal/config"
	"aurago/internal/decisions/consumers"
	"aurago/internal/security"
)

const defaultWebhookDeliveryConcurrency = 32

// SSEBroadcaster is an interface for pushing events to connected browsers.
type SSEBroadcaster interface {
	Send(event, detail string)
}

// Handler processes incoming webhook HTTP requests.
type Handler struct {
	mu             gosync.RWMutex // protects maxPayloadSize, rateLimiter and tokenSource during hot-reload
	manager        *Manager
	tokenManager   *security.TokenManager
	tokenSource    func() *security.TokenManager // live lookup set by the server; wins over tokenManager
	vault          *security.Vault
	guardian       *security.Guardian
	llmGuardian    *security.LLMGuardian
	cfg            *config.Config
	runtimeSource  func() (*config.Config, *security.Guardian, *security.LLMGuardian)
	logger         *slog.Logger
	serverPort     int
	internalToken  string
	maxPayloadSize int64
	rateLimiter    *RateLimiter
	deliverySlots  chan struct{}
	sse            SSEBroadcaster
	decisions      consumers.Service
}

// NewHandler creates a webhook receiver handler.
func NewHandler(manager *Manager, tokenManager *security.TokenManager, vault *security.Vault, guardian *security.Guardian, llmGuardian *security.LLMGuardian, cfg *config.Config, logger *slog.Logger, serverPort int, maxPayloadSize int64, rateLimit int) *Handler {
	return &Handler{
		manager:        manager,
		tokenManager:   tokenManager,
		vault:          vault,
		guardian:       guardian,
		llmGuardian:    llmGuardian,
		cfg:            cfg,
		logger:         logger,
		serverPort:     serverPort,
		maxPayloadSize: maxPayloadSize,
		rateLimiter:    NewRateLimiter(rateLimit),
		deliverySlots:  make(chan struct{}, defaultWebhookDeliveryConcurrency),
	}
}

// Reconfigure updates the payload size limit and rate limiter without restarting.
// Safe to call concurrently with in-flight requests.
func (h *Handler) Reconfigure(maxPayloadSize int64, rateLimit int) {
	h.mu.Lock()
	h.maxPayloadSize = maxPayloadSize
	h.rateLimiter = NewRateLimiter(rateLimit)
	h.mu.Unlock()
}

// SetRuntimeSource resolves the current config and matching security services.
// The source must return an immutable snapshot and must not retain handler locks.
func (h *Handler) SetRuntimeSource(source func() (*config.Config, *security.Guardian, *security.LLMGuardian)) {
	h.mu.Lock()
	h.runtimeSource = source
	h.mu.Unlock()
}

func (h *Handler) runtimeSnapshot() (*config.Config, *security.Guardian, *security.LLMGuardian) {
	h.mu.RLock()
	source, cfg, guardian, llmGuardian := h.runtimeSource, h.cfg, h.guardian, h.llmGuardian
	h.mu.RUnlock()
	if source != nil {
		return source()
	}
	return cfg, guardian, llmGuardian
}

// SetSSE sets the SSE broadcaster for notification delivery.
func (h *Handler) SetSSE(sse SSEBroadcaster) {
	h.sse = sse
}

// SetInternalToken configures the loopback auth token used for internal delivery.
func (h *Handler) SetInternalToken(token string) {
	h.mu.Lock()
	h.internalToken = token
	h.mu.Unlock()
}

// SetTokenManagerSource makes the handler resolve the live token store on every
// request. The server replaces its TokenManager after a backup import; without
// a source the handler would keep validating and touching the stale instance.
func (h *Handler) SetTokenManagerSource(source func() *security.TokenManager) {
	h.mu.Lock()
	h.tokenSource = source
	h.mu.Unlock()
}

func (h *Handler) tokens() *security.TokenManager {
	h.mu.RLock()
	source := h.tokenSource
	fallback := h.tokenManager
	h.mu.RUnlock()
	if source != nil {
		if live := source(); live != nil {
			return live
		}
	}
	return fallback
}

func (h *Handler) log() *slog.Logger {
	if h.logger != nil {
		return h.logger
	}
	return slog.Default()
}

func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, `{"error":"method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}

	// Snapshot hot-reloadable values under read lock so Reconfigure can run concurrently.
	h.mu.RLock()
	maxPayloadSize := h.maxPayloadSize
	rateLimiter := h.rateLimiter
	internalToken := h.internalToken
	liveRuntime := h.runtimeSource != nil
	h.mu.RUnlock()

	// Extract slug from path: /webhook/{slug}
	slug := strings.TrimPrefix(r.URL.Path, "/webhook/")
	slug = strings.TrimSuffix(slug, "/")
	if slug == "" {
		http.Error(w, `{"error":"missing webhook slug"}`, http.StatusNotFound)
		return
	}

	cfg, guardian, llmGuardian := h.runtimeSnapshot()
	if liveRuntime && (cfg == nil || !cfg.Webhooks.Enabled) {
		http.Error(w, `{"error":"webhooks disabled"}`, http.StatusServiceUnavailable)
		return
	}
	sourceIP := requestSourceIP(r, cfg != nil && cfg.Server.HTTPS.BehindProxy)

	// 1. Lookup webhook by slug
	wh, err := h.manager.GetBySlug(slug)
	if err != nil {
		h.logEvent("", "", 404, sourceIP, 0, false, "webhook not found: "+slug)
		http.Error(w, `{"error":"not found"}`, http.StatusNotFound)
		return
	}

	if !wh.Enabled {
		h.logEvent(wh.ID, wh.Name, 403, sourceIP, 0, false, "webhook disabled")
		http.Error(w, `{"error":"webhook disabled"}`, http.StatusForbidden)
		return
	}
	if wh.Format.ReplayProtection {
		wh.Format.SignatureSecret = ""
	}
	if wh.Format.SignatureSecret == "" && h.vault != nil {
		if secret, err := h.vault.ReadSecret(SignatureSecretVaultKey(wh.ID)); err == nil && strings.TrimSpace(secret) != "" {
			wh.Format.SignatureSecret = secret
		}
	}
	if err := validateSignatureConfiguration(wh.Format); err != nil {
		h.logEvent(wh.ID, wh.Name, http.StatusServiceUnavailable, sourceIP, 0, false, err.Error())
		http.Error(w, `{"error":"webhook signature configuration unavailable"}`, http.StatusServiceUnavailable)
		return
	}

	// 2. Token validation
	if r.URL.Query().Has("token") {
		h.logEvent(wh.ID, wh.Name, 401, sourceIP, 0, false, "query token rejected")
		http.Error(w, `{"error":"query token is not supported"}`, http.StatusUnauthorized)
		return
	}
	rawToken := extractToken(r)
	// Only HMAC-SHA256 may stand in for the bearer token. sha1 webhooks still
	// verify their signature below, but they must also present their token.
	signatureAlgo := strings.ToLower(strings.TrimSpace(wh.Format.SignatureAlgo))
	signedOnly := rawToken == "" && wh.Format.SignatureHeader != "" &&
		wh.Format.SignatureSecret != "" && signatureAlgo == "sha256"
	if rawToken == "" && !signedOnly {
		h.logEvent(wh.ID, wh.Name, 401, sourceIP, 0, false, "no token provided")
		http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
		return
	}
	rateKey := "signed:" + wh.ID + ":" + sourceIP
	var tokens *security.TokenManager
	touchTokenID := ""
	if !signedOnly {
		tokens = h.tokens()
		if tokens == nil {
			h.logEvent(wh.ID, wh.Name, http.StatusServiceUnavailable, sourceIP, 0, false, "token store unavailable")
			http.Error(w, `{"error":"token store unavailable"}`, http.StatusServiceUnavailable)
			return
		}
		tokenMeta, valid := tokens.Validate(rawToken, "webhook")
		if !valid {
			h.logEvent(wh.ID, wh.Name, 401, sourceIP, 0, false, "invalid or expired token")
			http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
			return
		}
		if strings.TrimSpace(wh.TokenID) == "" || tokenMeta.ID != wh.TokenID {
			h.logEvent(wh.ID, wh.Name, 403, sourceIP, 0, false, "token not allowed for webhook")
			http.Error(w, `{"error":"forbidden"}`, http.StatusForbidden)
			return
		}
		rateKey = tokenMeta.ID
		touchTokenID = tokenMeta.ID
	}

	// Protected events use rate admission after authenticated duplicate lookup.
	if !wh.Format.ReplayProtection && rateLimiter != nil && !rateLimiter.Allow(rateKey) {
		h.logEvent(wh.ID, wh.Name, 429, sourceIP, 0, false, "rate limit exceeded")
		http.Error(w, `{"error":"rate limit exceeded"}`, http.StatusTooManyRequests)
		return
	}
	if !wh.Format.ReplayProtection && touchTokenID != "" {
		tokens.TouchLastUsed(touchTokenID)
	}

	// 4. Read body
	body, err := io.ReadAll(io.LimitReader(r.Body, maxPayloadSize+1))
	if err != nil {
		h.logEvent(wh.ID, wh.Name, 400, sourceIP, 0, false, "failed to read body")
		http.Error(w, `{"error":"failed to read body"}`, http.StatusBadRequest)
		return
	}
	if int64(len(body)) > maxPayloadSize {
		h.logEvent(wh.ID, wh.Name, 413, sourceIP, len(body), false, "payload too large")
		http.Error(w, `{"error":"payload too large"}`, http.StatusRequestEntityTooLarge)
		return
	}
	rawPayloadSize := len(body)

	// 5. Content-Type validation
	ct := r.Header.Get("Content-Type")
	if !isAcceptedContentType(ct, wh.Format.AcceptedContentTypes) {
		h.logEvent(wh.ID, wh.Name, 415, sourceIP, len(body), false, "unsupported content type: "+ct)
		http.Error(w, `{"error":"unsupported content type"}`, http.StatusUnsupportedMediaType)
		return
	}

	// 6. HMAC signature validation (optional)
	signedBody, nonce := body, ""
	if wh.Format.ReplayProtection {
		signedBody, nonce, err = replaySignatureBody(r, body, time.Now())
		if err != nil {
			http.Error(w, `{"error":"invalid webhook timestamp or nonce"}`, http.StatusForbidden)
			return
		}
	}
	if wh.Format.SignatureHeader != "" {
		sigHeader := r.Header.Get(wh.Format.SignatureHeader)
		if !verifySignature(signedBody, sigHeader, wh.Format.SignatureSecret, wh.Format.SignatureAlgo) {
			h.logEvent(wh.ID, wh.Name, 403, sourceIP, len(body), false, "signature verification failed")
			http.Error(w, `{"error":"signature verification failed"}`, http.StatusForbidden)
			return
		}
	}

	// 7. Validate and prepare the payload while preserving the original body for callbacks.
	prepared, err := PreparePayload(body, ct, wh.Format.Fields, defaultPromptPayloadRunes)
	if err != nil {
		status := http.StatusBadRequest
		var payloadErr *PayloadError
		if errors.As(err, &payloadErr) {
			status = payloadErr.StatusCode
		}
		h.logEvent(wh.ID, wh.Name, status, sourceIP, rawPayloadSize, false, err.Error())
		http.Error(w, fmt.Sprintf(`{"error":%q}`, err.Error()), status)
		return
	}
	fields := prepared.Fields
	headers := extractHeaders(r)

	var releaseDelivery func()
	rateLimited := false
	admit := func() bool {
		if wh.Format.ReplayProtection && rateLimiter != nil && !rateLimiter.Allow(rateKey) {
			rateLimited = true
			return false
		}
		var ok bool
		releaseDelivery, ok = h.acquireDeliverySlot()
		return ok
	}
	queued := false
	defer func() {
		if !queued && releaseDelivery != nil {
			releaseDelivery()
		}
	}()
	if wh.Format.ReplayProtection {
		duplicate, err := h.manager.claimNonce(r.Context(), wh.ID, nonce, time.Now(), admit)
		if err != nil {
			if rateLimited {
				h.logEvent(wh.ID, wh.Name, 429, sourceIP, rawPayloadSize, false, "rate limit exceeded")
				http.Error(w, `{"error":"rate limit exceeded"}`, http.StatusTooManyRequests)
				return
			}
			h.logEvent(wh.ID, wh.Name, 503, sourceIP, rawPayloadSize, false, "replay admission unavailable")
			http.Error(w, `{"error":"webhook replay admission unavailable"}`, http.StatusServiceUnavailable)
			return
		}
		if duplicate {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]string{"status": "duplicate"})
			return
		}
		if touchTokenID != "" {
			tokens.TouchLastUsed(touchTokenID)
		}
	} else if !admit() {
		h.logEvent(wh.ID, wh.Name, 503, sourceIP, rawPayloadSize, false, "delivery queue full")
		http.Error(w, `{"error":"webhook delivery queue full"}`, http.StatusServiceUnavailable)
		return
	}

	// 8. Scan raw payload before rendering or dispatching any raw callback.
	// All webhook payloads are external, untrusted data — always isolate them.
	var quarantine *security.GuardianResult
	if guardian != nil {
		scan := guardian.ScanForInjectionLocal(string(body))
		if scan.Level >= security.ThreatHigh {
			result := security.ContentScanQuarantine(security.QuarantineSuspicious)
			quarantine = &result
		}
	}
	scanDocuments := cfg != nil && cfg.LLMGuardian.ScanDocuments
	if quarantine == nil && scanDocuments {
		if guardian == nil || llmGuardian == nil {
			result := security.ContentScanQuarantine(security.QuarantineUnavailable)
			quarantine = &result
		} else {
			llmResult := llmGuardian.EvaluateContent(r.Context(), "document", string(body))
			if llmResult.Decision != security.DecisionAllow {
				reason := llmResult.QuarantineReason
				if reason == "" {
					reason = security.QuarantineSuspicious
				}
				result := security.ContentScanQuarantine(reason)
				quarantine = &result
			}
		}
	}
	if quarantine != nil {
		queued = true
		h.quarantineWebhook(w, wh, internalToken, sourceIP, rawPayloadSize, *quarantine, releaseDelivery)
		return
	}

	// 9. Render prompt
	prompt, err := renderPrompt(wh, prepared.PromptPayload, fields, headers)
	if err != nil {
		h.log().Error("Failed to render webhook prompt", "error", err, "webhook", wh.Name)
		prompt = fmt.Sprintf("[Webhook: %s]\nPayload:\n%s", wh.Name, prepared.PromptPayload)
	}

	// 9. Respond immediately, deliver async
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	json.NewEncoder(w).Encode(map[string]string{"status": "accepted"})

	queued = true
	// 10. Delivery. Silent mode only records local state, so keep it synchronous
	// to avoid leaving test temp directories in use after the handler returns.
	deliver := func() {
		defer releaseDelivery()
		defer func() {
			if rec := recover(); rec != nil {
				h.log().Error("[Webhook] Delivery panic", "error", rec, "webhook", wh.Name)
			}
		}()

		delivered := false
		var deliveryErr string

		switch wh.Delivery.Mode {
		case DeliveryModeMessage:
			hint, suppress := h.askWebhookDecision(context.Background(), cfg, wh, prepared.PromptPayload)
			if suppress {
				deliveryErr = DecisionSuppressedError
				h.log().Info("[Webhook] Agent message suppressed by decision", "webhook", wh.Name)
			} else if deliverErr := h.deliverMessage(prompt+hint, internalToken); deliverErr != nil {
				deliveryErr = deliverErr.Error()
				h.log().Error("Webhook message delivery failed", "error", deliverErr, "webhook", wh.Name)
			} else {
				delivered = true
			}
			if h.sse != nil {
				sendSSEJSON(h.sse, "webhook_received", map[string]interface{}{"name": wh.Name, "slug": wh.Slug})
			}

		case DeliveryModeNotify:
			if h.sse != nil {
				sendSSEJSON(h.sse, "webhook_received", map[string]interface{}{"name": wh.Name, "slug": wh.Slug, "payload": prepared.RawPreview})
			}
			delivered = true

		case DeliveryModeSilent:
			delivered = true
		}

		h.manager.RecordFire(wh.ID)
		h.manager.NotifyWebhookFired(wh.ID, prepared.RawPayload)
		h.logEvent(wh.ID, wh.Name, 200, sourceIP, rawPayloadSize, delivered, deliveryErr)
	}
	if wh.Delivery.Mode == DeliveryModeSilent {
		deliver()
		return
	}
	go deliver()
}

func (h *Handler) quarantineWebhook(w http.ResponseWriter, wh Webhook, internalToken, sourceIP string, payloadSize int, result security.GuardianResult, release func()) {
	security.ReportGuardianDecision("webhook", "incoming", "", "", result)
	mode := wh.Delivery.Mode
	hasMissionTarget := h.manager != nil && h.manager.HasMissionTriggers(wh.ID)
	sendAgentNotice := mode == DeliveryModeMessage || hasMissionTarget

	h.log().Warn("[Webhook] Quarantined incoming payload", "webhook", wh.ID, "category", result.QuarantineReason)
	http.Error(w, `{"error":"payload quarantined by guardian"}`, http.StatusForbidden)

	deliverNotice := func() {
		if release != nil {
			defer release()
		}
		sseDelivered := false
		var deliveryErr string
		if mode != DeliveryModeSilent && h.sse != nil {
			sendSSEJSON(h.sse, "webhook_received", map[string]interface{}{
				"name": wh.Name, "slug": wh.Slug, "quarantined": true,
				"category": string(result.QuarantineReason),
			})
			sseDelivered = true
		}
		delivered := sseDelivered
		if sendAgentNotice {
			notice := security.QuarantineNotice("webhook", wh.ID, result)
			if err := h.deliverMessage(notice, internalToken); err != nil {
				delivered = false
				deliveryErr = err.Error()
				h.log().Error("Webhook quarantine notice delivery failed", "error", err, "webhook", wh.ID)
			} else {
				delivered = true
			}
		}
		h.logEvent(wh.ID, wh.Name, http.StatusForbidden, sourceIP, payloadSize, delivered, deliveryErr)
	}
	if sendAgentNotice {
		go deliverNotice()
	} else {
		deliverNotice()
	}
}

func (h *Handler) acquireDeliverySlot() (func(), bool) {
	if h.deliverySlots == nil {
		return func() {}, true
	}
	select {
	case h.deliverySlots <- struct{}{}:
		return func() { <-h.deliverySlots }, true
	default:
		return nil, false
	}
}

// internalAPIURL returns the base URL for internal loopback API calls, respecting HTTPS config.
func (h *Handler) internalAPIURL() string {
	cfg, _, _ := h.runtimeSnapshot()
	if cfg == nil {
		return fmt.Sprintf("http://127.0.0.1:%d", h.serverPort)
	}
	if port := dedicatedInternalLoopbackPort(cfg); port > 0 {
		return fmt.Sprintf("http://127.0.0.1:%d", port)
	}
	scheme := "http"
	port := h.serverPort
	if cfg.Server.HTTPS.Enabled {
		scheme = "https"
		if cfg.Server.HTTPS.HTTPSPort > 0 {
			port = cfg.Server.HTTPS.HTTPSPort
		} else {
			port = 443
		}
	}
	return fmt.Sprintf("%s://127.0.0.1:%d", scheme, port)
}

func dedicatedInternalLoopbackPort(cfg *config.Config) int {
	if cfg == nil {
		return 0
	}
	if cfg.CloudflareTunnel.LoopbackPort > 0 {
		return cfg.CloudflareTunnel.LoopbackPort
	}
	if !cfg.Server.HTTPS.Enabled {
		return 0
	}
	port := cfg.Server.Port
	if port <= 0 || port == cfg.Server.HTTPS.HTTPSPort {
		return 0
	}
	if cfg.Server.HTTPS.HTTPPort > 0 && port == cfg.Server.HTTPS.HTTPPort {
		return 0
	}
	return port
}

func newInternalWebhookHTTPClient(timeout time.Duration) *http.Client {
	return &http.Client{
		Timeout: timeout,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
		Transport: &http.Transport{
			TLSClientConfig:   &tls.Config{InsecureSkipVerify: true}, // SECURE: only used for 127.0.0.1 loopback delivery
			ForceAttemptHTTP2: false,
			DisableKeepAlives: true,
		},
	}
}

func (h *Handler) deliverMessage(prompt string, internalToken string) error {
	return h.postInternalWebhook(prompt, internalToken)
}

type webhookDeliveryStatusError struct {
	status int
}

func (e *webhookDeliveryStatusError) Error() string {
	return fmt.Sprintf("agent returned status %d", e.status)
}

func (h *Handler) postInternalWebhook(prompt string, internalToken string) error {
	url := h.internalAPIURL() + "/v1/chat/completions"
	payload := map[string]interface{}{
		"model":  "aurago",
		"stream": false,
		"messages": []map[string]string{
			{"role": "user", "content": prompt},
		},
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	req, err := http.NewRequest("POST", url, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Internal-Webhook", "true")
	if internalToken != "" {
		req.Header.Set("X-Internal-FollowUp", "true")
		req.Header.Set("X-Internal-Token", internalToken)
	}

	client := newInternalWebhookHTTPClient(2 * time.Minute)
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("agent delivery outcome unknown: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return &webhookDeliveryStatusError{status: resp.StatusCode}
	}
	return nil
}

func extractToken(r *http.Request) string {
	auth := r.Header.Get("Authorization")
	if strings.HasPrefix(auth, "Bearer ") {
		return strings.TrimPrefix(auth, "Bearer ")
	}
	return ""
}

func requestSourceIP(r *http.Request, behindProxy bool) string {
	if behindProxy {
		if forwarded := strings.TrimSpace(strings.Split(r.Header.Get("X-Forwarded-For"), ",")[0]); forwarded != "" {
			return forwarded
		}
	}
	host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err == nil {
		return host
	}
	return strings.TrimSpace(r.RemoteAddr)
}

func isAcceptedContentType(ct string, accepted []string) bool {
	if len(accepted) == 0 {
		return true
	}
	ct = strings.ToLower(strings.Split(ct, ";")[0])
	ct = strings.TrimSpace(ct)
	for _, a := range accepted {
		if strings.ToLower(strings.TrimSpace(a)) == ct {
			return true
		}
	}
	return false
}

func verifySignature(body []byte, sigHeader, secret, algo string) bool {
	if sigHeader == "" {
		return false
	}
	switch strings.ToLower(algo) {
	case "sha256":
		mac := hmac.New(sha256.New, []byte(secret))
		mac.Write(body)
		expected := "sha256=" + hex.EncodeToString(mac.Sum(nil))
		return hmac.Equal([]byte(expected), []byte(sigHeader))
	case "sha1":
		mac := hmac.New(sha1.New, []byte(secret))
		mac.Write(body)
		expected := "sha1=" + hex.EncodeToString(mac.Sum(nil))
		return hmac.Equal([]byte(expected), []byte(sigHeader))
	case "plain":
		return hmac.Equal([]byte(sigHeader), []byte(secret))
	default:
		return false
	}
}

func extractFields(body []byte, mappings []FieldMapping) map[string]interface{} {
	if len(mappings) == 0 {
		return nil
	}
	var raw map[string]interface{}
	if err := json.Unmarshal(body, &raw); err != nil {
		return nil
	}
	return extractMappedFields(raw, mappings)
}

func getNestedValue(data map[string]interface{}, path string) interface{} {
	parts := strings.Split(path, ".")
	var current interface{} = data
	for _, part := range parts {
		m, ok := current.(map[string]interface{})
		if !ok {
			return nil
		}
		current, ok = m[part]
		if !ok {
			return nil
		}
	}
	return current
}

func extractHeaders(r *http.Request) map[string]string {
	headers := make(map[string]string)
	for key := range r.Header {
		headers[key] = r.Header.Get(key)
	}
	return headers
}

func renderPrompt(wh Webhook, rawPayload string, fields map[string]interface{}, headers map[string]string) (string, error) {
	tmplStr := wh.Delivery.PromptTemplate
	data := PromptData{
		WebhookName: wh.Name,
		Slug:        wh.Slug,
		Payload:     rawPayload,
		Fields:      fields,
		Headers:     headers,
		Timestamp:   time.Now().UTC().Format(time.RFC3339),
	}
	return renderPromptTemplate(tmplStr, data)
}

func truncateStr(s string, maxLen int) string {
	return truncateRunes(s, maxLen)
}

func sendSSEJSON(sse SSEBroadcaster, event string, detail map[string]interface{}) {
	data, err := json.Marshal(detail)
	if err != nil {
		return
	}
	sse.Send(event, string(data))
}

func (h *Handler) logEvent(webhookID, webhookName string, statusCode int, sourceIP string, payloadSize int, delivered bool, errMsg string) {
	h.manager.GetLog().Append(LogEntry{
		Timestamp:   time.Now().UTC(),
		WebhookID:   webhookID,
		WebhookName: webhookName,
		StatusCode:  statusCode,
		SourceIP:    sourceIP,
		PayloadSize: payloadSize,
		Delivered:   delivered,
		Error:       errMsg,
	})
}

// RateLimiter provides per-token rate limiting using a token bucket.
type RateLimiter struct {
	mu       gosync.Mutex
	capacity float64
	refill   float64
	now      func() time.Time
	buckets  map[string]*rateBucket
}

type rateBucket struct {
	tokens    float64
	updatedAt time.Time
}

// NewRateLimiter creates a rate limiter. limit=0 means unlimited.
func NewRateLimiter(limit int) *RateLimiter {
	return newRateLimiterWithClock(limit, time.Now)
}

func newRateLimiterWithClock(limit int, now func() time.Time) *RateLimiter {
	if limit <= 0 {
		return nil
	}
	if now == nil {
		now = time.Now
	}
	return &RateLimiter{
		capacity: float64(limit),
		refill:   float64(limit) / time.Minute.Seconds(),
		now:      now,
		buckets:  make(map[string]*rateBucket),
	}
}

// Allow checks if a request from the given token ID is within rate limits.
func (rl *RateLimiter) Allow(tokenID string) bool {
	if rl == nil || rl.capacity <= 0 {
		return true
	}
	rl.mu.Lock()
	defer rl.mu.Unlock()

	now := rl.now()
	if len(rl.buckets) >= 4096 {
		for key, bucket := range rl.buckets {
			if now.Sub(bucket.updatedAt) >= 5*time.Minute {
				delete(rl.buckets, key)
			}
		}
	}
	bucket, ok := rl.buckets[tokenID]
	if !ok {
		if len(rl.buckets) >= 4096 {
			return false
		}
		rl.buckets[tokenID] = &rateBucket{tokens: rl.capacity - 1, updatedAt: now}
		return true
	}
	elapsed := now.Sub(bucket.updatedAt).Seconds()
	if elapsed > 0 {
		bucket.tokens = min(rl.capacity, bucket.tokens+elapsed*rl.refill)
		bucket.updatedAt = now
	}
	if bucket.tokens < 1 {
		return false
	}
	bucket.tokens--
	return true
}

// --- Public helpers for use by admin handlers (test endpoint) ---

// ExtractFieldsPublic is a public wrapper for extractFields.
func ExtractFieldsPublic(body []byte, mappings []FieldMapping) map[string]interface{} {
	return extractFields(body, mappings)
}

// RenderPromptPublic is a public wrapper for renderPrompt.
func RenderPromptPublic(wh Webhook, rawPayload string, fields map[string]interface{}, headers map[string]string) (string, error) {
	return renderPrompt(wh, rawPayload, fields, headers)
}
