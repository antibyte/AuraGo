package security

import (
	"context"
	"crypto/tls"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
	"time"

	"aurago/internal/httporigin"
)

// MaxSSRFResponseBytes is the largest response body a public scraper GET may keep.
const MaxSSRFResponseBytes = 5 << 20

// ScraperUserAgent identifies AuraGo on static, RSS, and auto fetches.
const ScraperUserAgent = "AuraGo/1.0 (+https://github.com/antibyte/AuraGo)"

// privateRanges holds all IP ranges that must not be reachable via user-supplied URLs.
var privateRanges []*net.IPNet

// ssrfPinnedIPsKey is the context key used to pass pre-validated, pinned IPs
// from NewSSRFProtectedHTTPClientForURL into the transport's DialContext,
// eliminating the second DNS resolution (TOCTOU prevention).
type ssrfPinnedIPsKey struct{}

func init() {
	for _, cidr := range []string{
		"0.0.0.0/8",      // This network (RFC 1122)
		"10.0.0.0/8",     // RFC 1918 private
		"100.64.0.0/10",  // CGNAT (RFC 6598); also used by Tailscale VPN IPs — blocked for api_request; the Tailscale tool uses its own dedicated HTTP client
		"127.0.0.0/8",    // Loopback
		"169.254.0.0/16", // Link-local / cloud metadata (AWS 169.254.169.254, GCP, Azure)
		"172.16.0.0/12",  // RFC 1918 private
		"192.168.0.0/16", // RFC 1918 private
		"::1/128",        // IPv6 loopback
		"fc00::/7",       // IPv6 unique-local (RFC 4193)
		"fe80::/10",      // IPv6 link-local
	} {
		_, ipNet, err := net.ParseCIDR(cidr)
		if err == nil {
			privateRanges = append(privateRanges, ipNet)
		}
	}
}

// isPrivateIP reports whether ip falls in a private or reserved range.
func isPrivateIP(ip net.IP) bool {
	if !isStrictPublicIP(ip) {
		return true
	}
	if ipv4 := ip.To4(); ipv4 != nil {
		ip = ipv4
	}
	for _, r := range privateRanges {
		if r.Contains(ip) {
			return true
		}
	}
	return false
}

// IsRestrictedNetworkIP reports whether an address is unsuitable for a
// public-only outbound connection, including loopback, metadata and CGNAT.
func IsRestrictedNetworkIP(ip net.IP) bool { return isPrivateIP(ip) }

// allowSSRFLoopback checks the AURAGO_SSRF_ALLOW_LOOPBACK environment variable.
// This is an ESCAPE HATCH for development and testing only.
//
// SECURITY WARNING: Setting AURAGO_SSRF_ALLOW_LOOPBACK=1 or =true DISABLES
// SSRF protection for loopback addresses (127.0.0.0/8, ::1). This allows the
// agent to access services bound to localhost, such as development servers,
// database admin panels, or internal APIs that should not be exposed publicly.
//
// RISKS WHEN ENABLED:
// - Agent could access internal admin interfaces (e.g., Redis, MongoDB admin panels)
// - Agent could reach local development APIs that may have security vulnerabilities
// - Bypasses defense-in-depth against SSRF attacks
//
// PRODUCTION: This flag MUST NOT be enabled in production environments.
// DEVELOPMENT ONLY: Only enable for local development where you intentionally
// need the agent to access local services (e.g., a local web server running on
// localhost for testing purposes).
func allowSSRFLoopback() bool {
	v := strings.TrimSpace(os.Getenv("AURAGO_SSRF_ALLOW_LOOPBACK"))
	return v == "1" || strings.EqualFold(v, "true")
}

// LoopbackEscapeHatch reports whether AURAGO_SSRF_ALLOW_LOOPBACK is set. Dial policies outside this package use it
// to admit loopback, and only loopback, as isAllowedPrivateIP does; development and tests only.
func LoopbackEscapeHatch() bool { return allowSSRFLoopback() }

// isAllowedPrivateIP checks if an IP address is allowed based on SSRF protections.
// When AURAGO_SSRF_ALLOW_LOOPBACK is set, only loopback addresses are permitted
// (RFC1918 private addresses and link-local addresses remain blocked).
func isAllowedPrivateIP(ip net.IP) bool {
	// Escape hatch for tests/dev: allow loopback only (still blocks RFC1918 and link-local).
	if allowSSRFLoopback() && ip != nil && ip.IsLoopback() {
		return true
	}
	return false
}

// ValidateSSRF validates rawURL to prevent Server-Side Request Forgery.
// It rejects non-HTTP(S) schemes, empty hosts, and URLs that resolve to
// private/internal IP addresses (RFC 1918, loopback, link-local, cloud metadata, etc.).
func ValidateSSRF(rawURL string) error {
	parsed, err := url.Parse(rawURL)
	if err != nil {
		return fmt.Errorf("invalid URL: %w", err)
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return fmt.Errorf("disallowed URL scheme %q: only http and https are permitted", parsed.Scheme)
	}
	host := parsed.Hostname()
	if host == "" {
		return fmt.Errorf("URL has no host")
	}

	if ip := net.ParseIP(host); ip != nil {
		if isPrivateIP(ip) {
			if isAllowedPrivateIP(ip) {
				return nil
			}
			return fmt.Errorf("access to internal address %s is blocked (SSRF protection)", ip)
		}
		return nil
	}

	ips, err := resolvePublicIPs(context.Background(), host)
	if err != nil {
		return fmt.Errorf("hostname resolution failed for %q: %w", host, err)
	}
	for _, ip := range ips {
		if isPrivateIP(ip) {
			if isAllowedPrivateIP(ip) {
				continue
			}
			return fmt.Errorf("access to internal address %s is blocked (SSRF protection)", ip)
		}
	}
	return nil
}

func resolvePublicIPs(ctx context.Context, host string) ([]net.IP, error) {
	resolver := net.Resolver{}
	lookupCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	addrs, err := resolver.LookupIPAddr(lookupCtx, host)
	if err != nil {
		return nil, err
	}
	if len(addrs) == 0 {
		return nil, fmt.Errorf("no A/AAAA records found")
	}

	ips := make([]net.IP, 0, len(addrs))
	for _, addr := range addrs {
		if isPrivateIP(addr.IP) {
			if isAllowedPrivateIP(addr.IP) {
				ips = append(ips, addr.IP)
				continue
			}
			return nil, fmt.Errorf("access to internal address %s is blocked (SSRF protection)", addr.IP)
		}
		ips = append(ips, addr.IP)
	}
	return ips, nil
}

func validatedSSRFDialTarget(ctx context.Context, addr string) (networkAddr string, serverName string, err error) {
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		return "", "", fmt.Errorf("invalid target address %q: %w", addr, err)
	}
	serverName = host
	if ip := net.ParseIP(host); ip != nil {
		if isPrivateIP(ip) {
			if isAllowedPrivateIP(ip) {
				return net.JoinHostPort(ip.String(), port), serverName, nil
			}
			return "", "", fmt.Errorf("access to internal address %s is blocked (SSRF protection)", ip)
		}
		return net.JoinHostPort(ip.String(), port), serverName, nil
	}

	// Check for a pinned IP injected by NewSSRFProtectedHTTPClientForURL to avoid a
	// second DNS resolution (TOCTOU prevention). If present, validate and use it directly.
	if pinned, ok := ctx.Value(ssrfPinnedIPsKey{}).(map[string]net.IP); ok {
		if ip, found := pinned[host]; found {
			if isPrivateIP(ip) {
				if isAllowedPrivateIP(ip) {
					return net.JoinHostPort(ip.String(), port), serverName, nil
				}
				return "", "", fmt.Errorf("access to internal address %s is blocked (SSRF protection)", ip)
			}
			return net.JoinHostPort(ip.String(), port), serverName, nil
		}
		return "", "", fmt.Errorf("unvalidated redirect target %q is blocked", host)
	}

	ips, err := resolvePublicIPs(ctx, host)
	if err != nil {
		return "", "", err
	}
	return net.JoinHostPort(ips[0].String(), port), serverName, nil
}

// NewSSRFProtectedHTTPClient returns an HTTP client that validates the initial URL,
// revalidates redirects, and pins outbound dials to a public IP selected during validation.
// Its redirect check is SSRF-only: a hop to another public origin is followed
// (without credential headers, see dropCredentialHeadersAcrossOrigins) and a
// 307/308 re-sends the body. Requests that carry credentials use
// NewSSRFProtectedHTTPClientSameOrigin instead.
func NewSSRFProtectedHTTPClient(timeout time.Duration) *http.Client {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = nil
	dialer := &net.Dialer{Timeout: 15 * time.Second}

	transport.DialContext = func(ctx context.Context, network, addr string) (net.Conn, error) {
		targetAddr, _, err := validatedSSRFDialTarget(ctx, addr)
		if err != nil {
			return nil, err
		}
		return dialer.DialContext(ctx, network, targetAddr)
	}
	transport.DialTLSContext = func(ctx context.Context, network, addr string) (net.Conn, error) {
		targetAddr, serverName, err := validatedSSRFDialTarget(ctx, addr)
		if err != nil {
			return nil, err
		}
		rawConn, err := dialer.DialContext(ctx, network, targetAddr)
		if err != nil {
			return nil, err
		}
		tlsConn := tls.Client(rawConn, &tls.Config{
			ServerName: serverName,
			MinVersion: tls.VersionTLS12,
		})
		if err := tlsConn.HandshakeContext(ctx); err != nil {
			rawConn.Close()
			return nil, err
		}
		return tlsConn, nil
	}

	client := &http.Client{
		Transport: transport,
		Timeout:   timeout,
	}
	client.CheckRedirect = func(req *http.Request, via []*http.Request) error {
		if len(via) >= 10 {
			return fmt.Errorf("stopped after 10 redirects")
		}
		pinned, err := pinSSRFURL(req.Context(), req.URL)
		if err != nil {
			return err
		}
		*req = *req.WithContext(context.WithValue(req.Context(), ssrfPinnedIPsKey{}, pinned))
		dropCredentialHeadersAcrossOrigins(req, via)
		return nil
	}
	return client
}

// ReadLimitedBody reads at most max+1 bytes. A body longer than max returns
// a nil slice and the error text "response exceeds 5 MiB". A shorter body is
// returned whole.
func ReadLimitedBody(r io.Reader, max int64) ([]byte, error) {
	if max < 0 {
		return nil, fmt.Errorf("response exceeds 5 MiB")
	}
	body, err := io.ReadAll(io.LimitReader(r, max+1))
	if err != nil {
		return nil, err
	}
	if int64(len(body)) > max {
		return nil, fmt.Errorf("response exceeds 5 MiB")
	}
	return body, nil
}

// GetPublic performs one SSRF-protected GET and returns the response
// Content-Type plus a body capped by MaxSSRFResponseBytes.
func GetPublic(ctx context.Context, rawURL string) (string, []byte, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if err := ValidateSSRF(rawURL); err != nil {
		return "", nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return "", nil, err
	}
	req.Header.Set("User-Agent", ScraperUserAgent)
	client := NewSSRFProtectedHTTPClient(20 * time.Second)
	resp, err := client.Do(req)
	if err != nil {
		return "", nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	body, err := ReadLimitedBody(resp.Body, MaxSSRFResponseBytes)
	if err != nil {
		return "", nil, err
	}
	return resp.Header.Get("Content-Type"), body, nil
}

// redirectCredentialHeaders are removed from a redirect that leaves the
// original origin, in addition to every header isRedirectCredentialHeader
// recognises by name.
var redirectCredentialHeaders = []string{"Authorization", "Proxy-Authorization", "Cookie", "X-Api-Key", "X-Auth-Token", "X-Goog-Api-Key"}

// redirectCredentialHeaderMarkers mark a header as a credential by name
// (X-Goog-Api-Key, X-Webhook-Token, My-Secret, X-Password, ...). Dropping a harmless match
// such as Idempotency-Key or X-CSRF-Token on a cross-origin hop costs nothing:
// the new origin could not validate it anyway.
var redirectCredentialHeaderMarkers = []string{"key", "token", "secret", "auth", "password"}

func isRedirectCredentialHeader(name string) bool {
	canonical := http.CanonicalHeaderKey(name)
	if slices.Contains(redirectCredentialHeaders, canonical) {
		return true
	}
	lower := strings.ToLower(canonical)
	for _, marker := range redirectCredentialHeaderMarkers {
		if strings.Contains(lower, marker) {
			return true
		}
	}
	return false
}

// dropCredentialHeadersAcrossOrigins strips credential headers from a
// redirect whose target is not the exact scheme/host/effective-port origin of
// the first request. net/http already drops Authorization and Cookie when the
// redirect leaves the original host and its subdomains; this also covers a hop
// to a subdomain, a scheme or port change, and custom API-key headers (such as
// Google's x-goog-api-key or a webhook's token header), which net/http
// forwards to any host.
func dropCredentialHeadersAcrossOrigins(req *http.Request, via []*http.Request) {
	if len(via) > 0 && httporigin.SameOrigin(req.URL, via[0].URL) {
		return
	}
	for name := range req.Header {
		if isRedirectCredentialHeader(name) {
			delete(req.Header, name)
		}
	}
}

// NewSSRFProtectedHTTPClientSameOrigin is NewSSRFProtectedHTTPClient for
// credentialed requests. Every redirect must first stay on the original
// request's exact scheme/host/effective-port origin (httporigin.SameOriginRedirect,
// so a foreign target is refused before it is resolved) and is then
// re-validated and re-pinned by the unchanged SSRF check.
func NewSSRFProtectedHTTPClientSameOrigin(timeout time.Duration) *http.Client {
	client := NewSSRFProtectedHTTPClient(timeout)
	ssrfCheck := client.CheckRedirect
	client.CheckRedirect = func(req *http.Request, via []*http.Request) error {
		if err := httporigin.SameOriginRedirect(req, via); err != nil {
			return err
		}
		return ssrfCheck(req, via)
	}
	return client
}

// NewSSRFProtectedHTTPClientForURL validates rawURL, resolves the hostname to an IP once,
// and returns an HTTP client whose transport is pinned to that IP — eliminating the TOCTOU
// window present when ValidateSSRF() and the dial happen in two separate DNS lookups.
// Use this instead of calling ValidateSSRF() + NewSSRFProtectedHTTPClient() separately
// when making a single outbound request to a user-supplied URL.
func NewSSRFProtectedHTTPClientForURL(rawURL string, timeout time.Duration) (*http.Client, error) {
	return NewSSRFProtectedHTTPClientForURLContext(context.Background(), rawURL, timeout)
}

// NewSSRFProtectedHTTPClientForURLContext also binds the initial DNS pinning to
// the request owner. The resulting transport still uses each request's context.
func NewSSRFProtectedHTTPClientForURLContext(ctx context.Context, rawURL string, timeout time.Duration) (*http.Client, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	parsed, err := url.Parse(rawURL)
	if err != nil {
		return nil, fmt.Errorf("invalid URL: %w", err)
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return nil, fmt.Errorf("disallowed URL scheme %q", parsed.Scheme)
	}
	host := parsed.Hostname()
	if host == "" {
		return nil, fmt.Errorf("URL has no host")
	}

	// Literal IP — validate and use directly (no DNS involved)
	if ip := net.ParseIP(host); ip != nil {
		if isPrivateIP(ip) {
			if isAllowedPrivateIP(ip) {
				return NewSSRFProtectedHTTPClient(timeout), nil
			}
			return nil, fmt.Errorf("access to internal address %s is blocked (SSRF protection)", ip)
		}
		return NewSSRFProtectedHTTPClient(timeout), nil
	}

	// Resolve once, validate, and pin the result into the transport context
	ips, err := resolvePublicIPs(ctx, host)
	if err != nil {
		return nil, fmt.Errorf("hostname resolution failed for %q: %w", host, err)
	}
	pinnedIPs := map[string]net.IP{host: ips[0]}

	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = nil
	dialer := &net.Dialer{Timeout: 15 * time.Second}

	dialWithPin := func(ctx context.Context, network, addr string) (net.Conn, error) {
		pinnedCtx := ctx
		if ctx.Value(ssrfPinnedIPsKey{}) == nil {
			pinnedCtx = context.WithValue(ctx, ssrfPinnedIPsKey{}, pinnedIPs)
		}
		targetAddr, _, err := validatedSSRFDialTarget(pinnedCtx, addr)
		if err != nil {
			return nil, err
		}
		return dialer.DialContext(ctx, network, targetAddr)
	}

	transport.DialContext = dialWithPin
	transport.DialTLSContext = func(ctx context.Context, network, addr string) (net.Conn, error) {
		pinnedCtx := ctx
		if ctx.Value(ssrfPinnedIPsKey{}) == nil {
			pinnedCtx = context.WithValue(ctx, ssrfPinnedIPsKey{}, pinnedIPs)
		}
		targetAddr, serverName, err := validatedSSRFDialTarget(pinnedCtx, addr)
		if err != nil {
			return nil, err
		}
		rawConn, err := dialer.DialContext(ctx, network, targetAddr)
		if err != nil {
			return nil, err
		}
		tlsConn := tls.Client(rawConn, &tls.Config{
			ServerName: serverName,
			MinVersion: tls.VersionTLS12,
		})
		if err := tlsConn.HandshakeContext(ctx); err != nil {
			rawConn.Close()
			return nil, err
		}
		return tlsConn, nil
	}

	client := &http.Client{
		Transport: transport,
		Timeout:   timeout,
	}
	client.CheckRedirect = func(req *http.Request, via []*http.Request) error {
		if len(via) >= 10 {
			return fmt.Errorf("stopped after 10 redirects")
		}
		pinned, err := pinSSRFURL(req.Context(), req.URL)
		if err != nil {
			return err
		}
		*req = *req.WithContext(context.WithValue(req.Context(), ssrfPinnedIPsKey{}, pinned))
		dropCredentialHeadersAcrossOrigins(req, via)
		return nil
	}
	return client, nil
}

func pinSSRFURL(ctx context.Context, target *url.URL) (map[string]net.IP, error) {
	if target == nil || (target.Scheme != "http" && target.Scheme != "https") || target.Hostname() == "" {
		return nil, fmt.Errorf("redirect target must use http or https")
	}
	host := target.Hostname()
	if literal := net.ParseIP(host); literal != nil {
		if isPrivateIP(literal) && !isAllowedPrivateIP(literal) {
			return nil, fmt.Errorf("access to internal address %s is blocked (SSRF protection)", literal)
		}
		return map[string]net.IP{host: literal}, nil
	}
	ips, err := resolvePublicIPs(ctx, host)
	if err != nil {
		return nil, fmt.Errorf("hostname resolution failed for %q: %w", host, err)
	}
	return map[string]net.IP{host: ips[0]}, nil
}

// NewStrictPublicHTTPClientForURL returns a DNS-pinned client for security-
// sensitive provider URLs. Unlike the general SSRF client, it never honors the
// AURAGO_SSRF_ALLOW_LOOPBACK development escape hatch and never follows
// redirects. Callers that intentionally support redirects must validate every
// hop and create a fresh client for that URL.
func NewStrictPublicHTTPClientForURL(rawURL string, timeout time.Duration) (*http.Client, error) {
	return NewStrictPublicHTTPClientForURLContext(context.Background(), rawURL, timeout)
}

// NewStrictPublicHTTPClientForURLContext also binds DNS resolution to the caller.
func NewStrictPublicHTTPClientForURLContext(ctx context.Context, rawURL string, timeout time.Duration) (*http.Client, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	parsed, err := url.Parse(rawURL)
	if err != nil {
		return nil, fmt.Errorf("invalid URL: %w", err)
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return nil, fmt.Errorf("disallowed URL scheme %q", parsed.Scheme)
	}
	if parsed.User != nil || parsed.Fragment != "" {
		return nil, fmt.Errorf("strict public URL must not contain credentials or fragments")
	}
	host := parsed.Hostname()
	if host == "" {
		return nil, fmt.Errorf("URL has no host")
	}

	var pinnedIP net.IP
	if literal := net.ParseIP(host); literal != nil {
		if !isStrictPublicIP(literal) {
			return nil, fmt.Errorf("access to internal address %s is blocked (strict SSRF protection)", literal)
		}
		pinnedIP = literal
	} else {
		lookupCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		addrs, lookupErr := net.DefaultResolver.LookupIPAddr(lookupCtx, host)
		if lookupErr != nil {
			return nil, fmt.Errorf("hostname resolution failed for %q: %w", host, lookupErr)
		}
		if len(addrs) == 0 {
			return nil, fmt.Errorf("hostname resolution failed for %q: no A/AAAA records found", host)
		}
		for _, addr := range addrs {
			if !isStrictPublicIP(addr.IP) {
				return nil, fmt.Errorf("access to internal address %s is blocked (strict SSRF protection)", addr.IP)
			}
		}
		pinnedIP = addrs[0].IP
	}

	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = nil
	dialer := &net.Dialer{Timeout: 15 * time.Second}
	dialPinned := func(ctx context.Context, network, addr string) (net.Conn, string, error) {
		dialHost, port, splitErr := net.SplitHostPort(addr)
		if splitErr != nil {
			return nil, "", fmt.Errorf("invalid target address %q: %w", addr, splitErr)
		}
		if !strings.EqualFold(strings.TrimSuffix(dialHost, "."), strings.TrimSuffix(host, ".")) {
			return nil, "", fmt.Errorf("redirected target host %q is blocked by strict SSRF protection", dialHost)
		}
		conn, dialErr := dialer.DialContext(ctx, network, net.JoinHostPort(pinnedIP.String(), port))
		return conn, dialHost, dialErr
	}
	transport.DialContext = func(ctx context.Context, network, addr string) (net.Conn, error) {
		conn, _, dialErr := dialPinned(ctx, network, addr)
		return conn, dialErr
	}
	transport.DialTLSContext = func(ctx context.Context, network, addr string) (net.Conn, error) {
		rawConn, serverName, dialErr := dialPinned(ctx, network, addr)
		if dialErr != nil {
			return nil, dialErr
		}
		tlsConn := tls.Client(rawConn, &tls.Config{ServerName: serverName, MinVersion: tls.VersionTLS12})
		if handshakeErr := tlsConn.HandshakeContext(ctx); handshakeErr != nil {
			_ = rawConn.Close()
			return nil, handshakeErr
		}
		return tlsConn, nil
	}

	return &http.Client{
		Transport: transport,
		Timeout:   timeout,
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}, nil
}
